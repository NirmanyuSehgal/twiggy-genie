import React, { useCallback, useEffect, useState } from 'react';
import { Flame, LogOut, MessageSquare, Package, Plug, Store } from 'lucide-react';
import { api, getStoredToken, setStoredToken, type TimeOfDayContext, type UserPreferences } from './api';
import type {
  CartSummary,
  ChatMessage,
  GroupOrder,
  Order,
  OrderPreview,
  ToolTraceItem,
  UserProfile,
} from '../shared/types';
import { AuthModal } from './components/AuthModal';
import { ChatPane } from './components/ChatPane';
import { CartPanel } from './components/CartPanel';
import { BrowseView } from './components/BrowseView';
import { OrderTracker } from './components/OrderTracker';
import { ProfileDrawer } from './components/ProfileDrawer';
import { GroupOrderModal } from './components/GroupOrderModal';
import { GroupOrderPage } from './components/GroupOrderPage';

type Tab = 'chat' | 'browse' | 'orders';

export function App() {
  // Public shareable group-order route: /group/:code
  const groupMatch = window.location.pathname.match(/^\/group\/([A-Za-z0-9-]+)$/);
  if (groupMatch) {
    return <GroupOrderPage code={groupMatch[1]} />;
  }

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [tab, setTab] = useState<Tab>('chat');
  const [llmMode, setLlmMode] = useState('local-planner');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDayContext | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);

  const [cart, setCart] = useState<CartSummary | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);

  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamingText, setStreamingText] = useState('');
  const [streamingTrace, setStreamingTrace] = useState<ToolTraceItem[]>([]);
  const [busy, setBusy] = useState(false);

  const [profileOpen, setProfileOpen] = useState(false);
  const [activeGroup, setActiveGroup] = useState<GroupOrder | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [meRes, cartRes, ordRes, convsRes] = await Promise.all([
        api.me(),
        api.getCart(),
        api.listOrders(),
        api.listConversations(),
      ]);
      setUser(meRes.user);
      setPreferences(meRes.preferences);
      setTimeOfDay(meRes.time_of_day);
      setCart(cartRes);
      setOrders(ordRes.orders);

      if (convsRes.conversations.length > 0 && !convId) {
        const latest = convsRes.conversations[0].id;
        setConvId(latest);
        const mRes = await api.getMessages(latest);
        setMessages(mRes.messages);
      }
    } catch {
      setStoredToken(null);
      setUser(null);
    }
  }, [convId]);

  useEffect(() => {
    api
      .health()
      .then((h) => {
        setLlmMode(h.llm_mode);
        setTimeOfDay(h.time_of_day);
      })
      .catch(() => {});

    if (getStoredToken()) {
      refreshAll().finally(() => setAuthReady(true));
    } else {
      setAuthReady(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // G3: Subscribe to real-time SSE for live cart & order status updates pushed into the chat!
  useEffect(() => {
    if (!user) return;
    const token = getStoredToken();
    if (!token) return;

    const es = new EventSource(`/api/events/stream?token=${encodeURIComponent(token)}`);

    es.addEventListener('cart_updated', (ev) => {
      try {
        setCart(JSON.parse((ev as MessageEvent).data));
      } catch {
        // ignore
      }
    });

    es.addEventListener('order_updated', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as Order;
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === updated.id);
          return exists ? prev.map((o) => (o.id === updated.id ? updated : o)) : [updated, ...prev];
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `evt_${updated.id}_${updated.status}_${Date.now()}`,
            conversation_id: convId || 'live',
            role: 'system_event',
            content: `🛵 Order #${updated.id} (${updated.restaurant_name}) → ${updated.status.replace(/_/g, ' ')}`,
            created_at: new Date().toISOString(),
          },
        ]);
      } catch {
        // ignore
      }
    });

    return () => es.close();
  }, [user, convId]);

  const handleAuthSuccess = (nextUser: UserProfile) => {
    setUser(nextUser);
    setConvId(null);
    setMessages([]);
    setTimeout(() => void refreshAll(), 50);
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setCart(null);
    setPreview(null);
    setOrders([]);
    setMessages([]);
    setConvId(null);
  };

  const handleSendChat = async (text: string) => {
    if (busy) return;
    const optimistic: ChatMessage = {
      id: `tmp_${Date.now()}`,
      conversation_id: convId || 'new',
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setStreamingText('');
    setStreamingTrace([]);
    setBusy(true);

    try {
      await api.streamChat(
        { conversation_id: convId, message: text },
        {
          onToken: (delta) => setStreamingText((t) => t + delta),
          onToolCall: (tc) => {
            setStreamingTrace((prev) => [
              ...prev,
              {
                id: tc.id,
                tool: tc.tool,
                args: tc.args,
                result_summary: 'Running…',
                status: 'ok',
                latency_ms: 0,
              },
            ]);
          },
          onToolResult: (item) => {
            setStreamingTrace((prev) => {
              const exists = prev.some((p) => p.id === item.id);
              return exists ? prev.map((p) => (p.id === item.id ? item : p)) : [...prev, item];
            });
          },
          onCartUpdated: (nextCart) => setCart(nextCart),
          onPreview: (nextPreview) => setPreview(nextPreview),
          onOrderPlaced: (ord) => {
            setPreview(null);
            setOrders((prev) => [ord, ...prev.filter((o) => o.id !== ord.id)]);
          },
          onDone: (res) => {
            setConvId(res.conversation_id);
            setMessages((prev) => [...prev, res.message]);
            if (res.preview) setPreview(res.preview);
            setStreamingText('');
            setStreamingTrace([]);
          },
          onError: (msg) => {
            setMessages((prev) => [
              ...prev,
              {
                id: `err_${Date.now()}`,
                conversation_id: convId || 'err',
                role: 'assistant',
                content: `Sorry, something went wrong: ${msg}`,
                created_at: new Date().toISOString(),
              },
            ]);
          },
        }
      );
    } finally {
      setBusy(false);
    }
  };

  const handleNewChat = async () => {
    const res = await api.createConversation();
    setConvId(res.id);
    setMessages([]);
    setPreview(null);
  };

  const handleUpdateQty = async (dishId: string, qty: number) => {
    const next = await api.updateCartQty(dishId, qty);
    setCart(next);
    setPreview(null);
  };

  const handleClearCart = async () => {
    const next = await api.clearCart();
    setCart(next);
    setPreview(null);
  };

  const handlePreviewCart = async () => {
    setBusy(true);
    try {
      const next = await api.previewOrder();
      setPreview(next);
      // Also reflect preview in chat so the confirmation card stays in sync
      await handleSendChat('preview order');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPreview = async (prev: OrderPreview) => {
    if (tab !== 'chat') setTab('chat');
    if (prev.requires_high_value_confirm) {
      await handleSendChat(`Yes, confirm high-value order ₹${prev.total}`);
    } else {
      await handleSendChat('yes');
    }
  };

  const handleStartGroupOrder = async (restaurantId: string) => {
    try {
      const group = await api.createGroupOrder(restaurantId);
      setActiveGroup(group);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to create group order');
    }
  };

  const handleCancelOrder = async (id: string) => {
    try {
      const updated = await api.cancelOrder(id);
      setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Cannot cancel order');
    }
  };

  const handleAdvanceOrder = async (id: string) => {
    try {
      const updated = await api.advanceOrder(id);
      setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Cannot advance order');
    }
  };

  if (!authReady) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100vh', color: 'var(--text-muted)' }}>
        Loading Twiggy Genie…
      </div>
    );
  }

  if (!user) {
    return <AuthModal onSuccess={handleAuthSuccess} />;
  }

  const activeOrder = orders.find((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED') || orders[0] || null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Flame size={18} />
          </div>
          <span>Twiggy Genie</span>
          <span className="brand-tag">MCP</span>
        </div>

        <nav className="nav-tabs">
          <button type="button" className={`nav-tab ${tab === 'chat' ? 'active' : ''}`} onClick={() => setTab('chat')}>
            <MessageSquare size={15} />
            <span>Genie Chat</span>
          </button>
          <button type="button" className={`nav-tab ${tab === 'browse' ? 'active' : ''}`} onClick={() => setTab('browse')}>
            <Store size={15} />
            <span>Browse Menus</span>
          </button>
          <button type="button" className={`nav-tab ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
            <Package size={15} />
            <span>Orders ({orders.length})</span>
          </button>
        </nav>

        <div className="topbar-right">
          <button type="button" className="profile-pill" onClick={() => setProfileOpen(true)}>
            <span className="avatar-dot">{user.name.charAt(0).toUpperCase()}</span>
            <span>{user.name.split(' ')[0]}</span>
            <span className="badge badge-veg">{user.diet}</span>
            <Plug size={13} color="var(--brand)" />
          </button>
          <button type="button" className="icon-btn" onClick={handleLogout} title="Sign out">
            <LogOut size={15} />
          </button>
        </div>
      </header>

      <main className={`workspace ${tab !== 'chat' ? 'full' : ''}`}>
        {tab === 'chat' && (
          <>
            <ChatPane
              user={user}
              messages={messages}
              streamingText={streamingText}
              streamingTrace={streamingTrace}
              busy={busy}
              llmMode={llmMode}
              timeOfDay={timeOfDay}
              preferences={preferences}
              onSend={handleSendChat}
              onNewChat={handleNewChat}
              onQuickConfirm={handleConfirmPreview}
            />
            <CartPanel
              user={user}
              cart={cart}
              preview={preview}
              activeOrder={activeOrder}
              busy={busy}
              onUpdateQty={handleUpdateQty}
              onClear={handleClearCart}
              onPreview={handlePreviewCart}
              onConfirmOrder={handleConfirmPreview}
              onStartGroupOrder={handleStartGroupOrder}
              onCancelOrder={handleCancelOrder}
              onAdvanceOrder={handleAdvanceOrder}
            />
          </>
        )}

        {tab === 'browse' && (
          <BrowseView
            user={user}
            onCartChanged={async () => {
              setCart(await api.getCart());
              setPreview(null);
            }}
            onStartGroupOrder={handleStartGroupOrder}
          />
        )}

        {tab === 'orders' && (
          <div className="browse-container" style={{ maxWidth: 820 }}>
            <h2 style={{ margin: '0 0 14px' }}>Your Orders</h2>
            {orders.length === 0 ? (
              <div className="panel-card" style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
                No orders yet! Start a chat with Genie or browse menus to place your first order.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {orders.map((ord) => (
                  <OrderTracker
                    key={ord.id}
                    order={ord}
                    onCancel={handleCancelOrder}
                    onAdvance={handleAdvanceOrder}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {profileOpen && (
        <ProfileDrawer
          user={user}
          onClose={() => setProfileOpen(false)}
          onSaved={(updated) => {
            setUser(updated);
            void refreshAll();
          }}
        />
      )}

      {activeGroup && (
        <GroupOrderModal
          group={activeGroup}
          onClose={() => setActiveGroup(null)}
          onImported={async (msg) => {
            setCart(await api.getCart());
            setTab('chat');
            setMessages((prev) => [
              ...prev,
              {
                id: `grp_${Date.now()}`,
                conversation_id: convId || 'live',
                role: 'system_event',
                content: msg,
                created_at: new Date().toISOString(),
              },
            ]);
          }}
        />
      )}
    </div>
  );
}
