import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Command, Flame, LogOut, MessageSquare, Package, Plug, ShoppingBag, Store, Users, X } from 'lucide-react';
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
import { LandingPage } from './components/LandingPage';
import { ChatPane } from './components/ChatPane';
import { CartPanel } from './components/CartPanel';
import { BrowseView } from './components/BrowseView';
import { OrderTracker } from './components/OrderTracker';
import { ProfileDrawer } from './components/ProfileDrawer';
import { GroupOrderModal } from './components/GroupOrderModal';
import { GroupOrdersView } from './components/GroupOrdersView';
import { GroupOrderPage } from './components/GroupOrderPage';
import { GITHUB_REPO_URL, GitHubLogo } from './components/SiteFooter';
import { ThemeToggle } from './components/ThemeToggle';
import { CommandPalette } from './components/CommandPalette';

type Tab = 'chat' | 'browse' | 'groups' | 'orders';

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
  const [groupOrders, setGroupOrders] = useState<GroupOrder[]>([]);

  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamingText, setStreamingText] = useState('');
  const [streamingTrace, setStreamingTrace] = useState<ToolTraceItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [liveToast, setLiveToast] = useState<string | null>(null);

  const [profileOpen, setProfileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [activeGroup, setActiveGroup] = useState<GroupOrder | null>(null);
  const [celebrationOrder, setCelebrationOrder] = useState<Order | null>(null);
  const [authModal, setAuthModal] = useState<{ open: boolean; mode: 'login' | 'signup' }>({ open: false, mode: 'signup' });
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState('');

  const convIdRef = useRef<string | null>(null);
  const tabRef = useRef<Tab>('chat');
  const lastPlacedOrderRef = useRef<string | null>(null);
  convIdRef.current = convId;
  tabRef.current = tab;

  const showLiveToast = useCallback((msg: string) => {
    setLiveToast(msg);
    setTimeout(() => {
      setLiveToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  const refreshAll = useCallback(async (loadConversation = true) => {
    try {
      const [meRes, cartRes, ordRes, grpRes, convsRes] = await Promise.all([
        api.me(),
        api.getCart(),
        api.listOrders(),
        api.listGroupOrders(),
        api.listConversations(),
      ]);
      setUser(meRes.user);
      setPreferences(meRes.preferences);
      setTimeOfDay(meRes.time_of_day);
      setCart(cartRes);
      setOrders(ordRes.orders);
      setGroupOrders(grpRes.group_orders);

      if (loadConversation && convsRes.conversations.length > 0 && !convIdRef.current) {
        const latest = convsRes.conversations[0].id;
        setConvId(latest);
        const mRes = await api.getMessages(latest);
        setMessages(mRes.messages);
        // Hydrate active preview card on reload if it still matches the current cart
        const lastAssistant = [...mRes.messages].reverse().find((m) => m.role === 'assistant');
        if (
          lastAssistant?.preview &&
          cartRes.items.length > 0 &&
          lastAssistant.preview.restaurant_id === cartRes.restaurant_id &&
          lastAssistant.preview.item_count === cartRes.item_count &&
          lastAssistant.preview.total === cartRes.total
        ) {
          setPreview(lastAssistant.preview);
        }
      }
    } catch {
      setStoredToken(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    api
      .health()
      .then((h) => {
        setLlmMode(h.llm_mode);
        setTimeOfDay(h.time_of_day);
      })
      .catch(() => {});

    if (getStoredToken()) {
      refreshAll(true).finally(() => setAuthReady(true));
    } else {
      setAuthReady(true);
    }
  }, [refreshAll]);

  // Cmd/Ctrl + K Command Palette shortcut (authenticated workspace)
  useEffect(() => {
    if (!user?.id) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [user?.id]);

  // G3: Single persistent SSE connection per authenticated user (never flickers on chat turn!)
  useEffect(() => {
    if (!user?.id) return;
    const token = getStoredToken();
    if (!token) return;

    const es = new EventSource(`/api/events/stream?token=${encodeURIComponent(token)}`);

    es.addEventListener('cart_updated', (ev) => {
      try {
        const nextCart = JSON.parse((ev as MessageEvent).data) as CartSummary;
        setCart(nextCart);
        // If cart changed externally (e.g. Claude Desktop / Cursor / MCP Inspector), clear stale preview lock
        setPreview((prev) => {
          if (!prev) return null;
          if (prev.total !== nextCart.total || prev.item_count !== nextCart.item_count || prev.restaurant_id !== nextCart.restaurant_id) {
            return null;
          }
          return prev;
        });
      } catch {
        // ignore
      }
    });

    es.addEventListener('group_updated', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as GroupOrder;
        setGroupOrders((prev) => {
          const exists = prev.some((g) => g.code === updated.code);
          return exists ? prev.map((g) => (g.code === updated.code ? updated : g)) : [updated, ...prev];
        });
        setActiveGroup((prev) => (prev && prev.code === updated.code ? updated : prev));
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

        // Refresh G2 preference memory when an order completes/places
        if (updated.status === 'PLACED' || updated.status === 'DELIVERED') {
          api.me().then((m) => setPreferences(m.preferences)).catch(() => {});
        }

        // Avoid duplicate system pill right after in-chat order confirmation
        if (updated.status === 'PLACED' && lastPlacedOrderRef.current === updated.id) {
          return;
        }
        const statusMsg = `Order #${updated.id} (${updated.restaurant_name}) → ${updated.status.replace(/_/g, ' ')}`;
        setMessages((prev) => [
          ...prev,
          {
            id: `evt_${updated.id}_${updated.status}_${Date.now()}`,
            conversation_id: convIdRef.current || 'live',
            role: 'system_event',
            content: `🛵 ${statusMsg}`,
            created_at: new Date().toISOString(),
          },
        ]);
        if (tabRef.current !== 'chat') {
          showLiveToast(statusMsg);
        }
      } catch {
        // ignore
      }
    });

    return () => es.close();
  }, [user?.id, showLiveToast]);

  const handleAuthSuccess = (nextUser: UserProfile) => {
    setUser(nextUser);
    setAuthModal({ open: false, mode: 'signup' });
    setDemoError('');
    setTab('chat');
    setConvId(null);
    setMessages([]);
    setPreview(null);
    setActiveGroup(null);
    setTimeout(() => void refreshAll(true), 40);
  };

  const handleQuickDemo = async () => {
    setDemoError('');
    setDemoLoading(true);
    try {
      const rand = Math.floor(Math.random() * 9000 + 1000);
      const res = await api.signup({
        name: 'Aarav',
        email: `aarav${rand}@twiggy.demo`,
        password: 'demo-password-123',
        city: 'Bengaluru',
        diet: 'veg',
        allergens: ['peanut'],
        default_budget: 500,
      });
      setStoredToken(res.token);
      handleAuthSuccess(res.user);
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setTab('chat');
    setCart(null);
    setPreview(null);
    setOrders([]);
    setGroupOrders([]);
    setPreferences(null);
    setMessages([]);
    setConvId(null);
    setActiveGroup(null);
    setProfileOpen(false);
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
            lastPlacedOrderRef.current = ord.id;
            setPreview(null);
            setOrders((prev) => [ord, ...prev.filter((o) => o.id !== ord.id)]);
            setCelebrationOrder(ord);
            setTimeout(() => {
              setCelebrationOrder((curr) => (curr?.id === ord.id ? null : curr));
            }, 3400);
            api.me().then((m) => setPreferences(m.preferences)).catch(() => {});
          },
          onDone: (res) => {
            setConvId(res.conversation_id);
            setMessages((prev) => [...prev, res.message]);
            if (res.preview) setPreview(res.preview);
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
      setStreamingText('');
      setStreamingTrace([]);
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

  // Single clean MCP preview call (no duplicate confirmation_id!)
  const handlePreviewCart = async () => {
    if (tab !== 'chat') setTab('chat');
    await handleSendChat('preview order');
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
      setGroupOrders((prev) => [group, ...prev.filter((g) => g.code !== group.code)]);
      setActiveGroup(group);
    } catch (err) {
      showLiveToast(err instanceof Error ? err.message : 'Failed to create group order');
    }
  };

  const handleGroupImported = async (msg: string) => {
    const [nextCart, nextGroups] = await Promise.all([api.getCart(), api.listGroupOrders()]);
    setCart(nextCart);
    setGroupOrders(nextGroups.group_orders);
    setPreview(null);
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
  };

  const handleImportGroupFromHub = async (code: string) => {
    try {
      const res = await api.importGroupOrder(code);
      const skipNote =
        res.skipped.length > 0
          ? ` (${res.skipped.length} item(s) skipped due to your diet/allergen guardrails)`
          : '';
      await handleGroupImported(`Imported group order ${code} into your cart${skipNote}!`);
    } catch (err) {
      showLiveToast(err instanceof Error ? err.message : 'Could not import group order');
    }
  };

  const handleCancelGroupFromHub = async (code: string) => {
    try {
      const updated = await api.cancelGroupOrder(code);
      setGroupOrders((prev) => prev.map((g) => (g.code === code ? updated : g)));
      showLiveToast(`Cancelled group order ${code}`);
    } catch (err) {
      showLiveToast(err instanceof Error ? err.message : 'Could not cancel group order');
    }
  };

  const handleCancelOrder = async (id: string) => {
    try {
      const updated = await api.cancelOrder(id);
      setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
    } catch (err) {
      showLiveToast(err instanceof Error ? err.message : 'Cannot cancel order');
    }
  };

  const handleAdvanceOrder = async (id: string) => {
    try {
      const updated = await api.advanceOrder(id);
      setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
    } catch (err) {
      showLiveToast(err instanceof Error ? err.message : 'Cannot advance order');
    }
  };

  const handleCopyMcpConfig = () => {
    const token = getStoredToken() || '';
    const snippet = JSON.stringify(
      {
        mcpServers: {
          'twiggy-genie': {
            url: `${window.location.origin}/mcp`,
            headers: { Authorization: `Bearer ${token}` },
          },
        },
      },
      null,
      2
    );
    void navigator.clipboard.writeText(snippet);
    showLiveToast('Copied MCP Config JSON to clipboard!');
  };

  const handleReorder = async (order: Order) => {
    let added = 0;
    let skipped = 0;
    let firstReplaced = false;
    for (const item of order.items) {
      try {
        await api.addToCart(item.dish_id, item.quantity, !firstReplaced);
        firstReplaced = true;
        added += 1;
      } catch (err) {
        const e = err as Error & { code?: string };
        if (e.code === 'RESTAURANT_CLOSED') {
          showLiveToast(`${order.restaurant_name} is currently closed`);
          return;
        }
        skipped += 1;
      }
    }
    if (added === 0) {
      showLiveToast('All items blocked by your current safety guardrails');
      return;
    }
    const nextCart = await api.getCart();
    setCart(nextCart);
    setPreview(null);
    setTab('chat');
    showLiveToast(
      skipped > 0
        ? `Re-added ${added} safe item(s) (${skipped} blocked by guardrails)`
        : `Re-added ${added} item(s) from ${order.restaurant_name}!`
    );
  };

  if (!authReady) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100vh', color: 'var(--text-muted)' }}>
        Loading Twiggy Genie…
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LandingPage
          onDemoLogin={handleQuickDemo}
          demoLoading={demoLoading}
          demoError={demoError}
          onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
        />
        {authModal.open && (
          <AuthModal
            asModal
            initialMode={authModal.mode}
            onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
            onSuccess={handleAuthSuccess}
          />
        )}
      </>
    );
  }

  const activeOrder = orders.find((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED') || orders[0] || null;
  const openGroupsCount = groupOrders.filter((g) => g.status === 'OPEN').length;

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
          <button type="button" className={`nav-tab ${tab === 'groups' ? 'active' : ''}`} onClick={() => setTab('groups')}>
            <Users size={15} />
            <span>Group Orders{openGroupsCount > 0 ? ` (${openGroupsCount})` : ''}</span>
          </button>
          <button type="button" className={`nav-tab ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
            <Package size={15} />
            <span>Orders ({orders.length})</span>
          </button>
        </nav>

        <div className="topbar-right">
          <button
            type="button"
            className="cmd-trigger-btn"
            onClick={() => setCmdOpen(true)}
            title="Command Palette (⌘K)"
            aria-label="Open command palette"
          >
            <Command size={13} />
            <kbd>K</kbd>
          </button>
          <ThemeToggle />
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="github-icon-btn"
            title="View source on GitHub"
            aria-label="View Twiggy Genie on GitHub"
          >
            <GitHubLogo size={16} />
          </a>
          <button
            type="button"
            className="icon-btn mobile-cart-btn"
            onClick={() => setMobileCartOpen(true)}
            aria-label="Open cart"
            title="View Cart"
          >
            <ShoppingBag size={15} />
            {(cart?.item_count ?? 0) > 0 && <span className="cart-count-dot">{cart!.item_count}</span>}
          </button>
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

      {liveToast && (
        <div className="live-toast" onClick={() => setLiveToast(null)}>
          <span className="pulse-dot" />
          <span>{liveToast}</span>
        </div>
      )}

      {celebrationOrder && (
        <div className="celebration-banner" onClick={() => setCelebrationOrder(null)} role="status">
          <div className="confetti-burst" aria-hidden="true">
            {Array.from({ length: 10 }).map((_, idx) => (
              <span key={idx} className={`confetti-piece cp-${idx}`} />
            ))}
          </div>
          <span className="celebration-check">
            <CheckCircle2 size={18} />
          </span>
          <div>
            <strong>Order Placed! · ₹{celebrationOrder.total}</strong>
            <span>
              {celebrationOrder.restaurant_name} · #{celebrationOrder.id}
            </span>
          </div>
        </div>
      )}

      <main className={`workspace ${tab !== 'chat' ? 'full' : ''}`}>
        {tab === 'chat' && (
          <div key="chat" className="tab-grid-enter">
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
              onOpenGroupHub={() => setTab('groups')}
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
              onOpenGroupHub={() => setTab('groups')}
              onCancelOrder={handleCancelOrder}
              onAdvanceOrder={handleAdvanceOrder}
            />
          </div>
        )}

        {tab === 'browse' && (
          <div key="browse" className="tab-panel-enter">
            <BrowseView
              user={user}
              onCartChanged={async () => {
                setCart(await api.getCart());
                setPreview(null);
              }}
              onStartGroupOrder={handleStartGroupOrder}
            />
          </div>
        )}

        {tab === 'groups' && (
          <div key="groups" className="tab-panel-enter">
            <GroupOrdersView
              user={user}
              groupOrders={groupOrders}
              onCreated={(group) => {
                setGroupOrders((prev) => [group, ...prev.filter((g) => g.code !== group.code)]);
                setActiveGroup(group);
              }}
              onOpenGroup={(group) => setActiveGroup(group)}
              onImportGroup={handleImportGroupFromHub}
              onCancelGroup={handleCancelGroupFromHub}
            />
          </div>
        )}

        {tab === 'orders' && (
          <div key="orders" className="browse-container tab-panel-enter" style={{ maxWidth: 820 }}>
            <h2 style={{ margin: '0 0 14px' }}>Your Orders</h2>
            {orders.length === 0 ? (
              <div className="panel-card empty-orders-card">
                <img src="/assets/empty-cart.jpg" alt="Empty tiffin box" className="empty-art" />
                <h3 style={{ margin: '4px 0 6px', fontSize: '1.08rem' }}>No orders yet</h3>
                <p style={{ margin: '0 0 18px', fontSize: '0.86rem', color: 'var(--text-muted)', maxWidth: 360 }}>
                  Start a chat with Genie or browse menus across {user.city} to place your first safe-checked order.
                </p>
                <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('chat')}>
                    <MessageSquare size={14} /> Chat with Genie
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab('browse')}>
                    <Store size={14} /> Browse Menus
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {orders.map((ord) => (
                  <OrderTracker
                    key={ord.id}
                    order={ord}
                    onCancel={handleCancelOrder}
                    onAdvance={handleAdvanceOrder}
                    onReorder={handleReorder}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {mobileCartOpen && (
        <div className="backdrop drawer" onClick={() => setMobileCartOpen(false)}>
          <div className="drawer-panel mobile-cart-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <strong style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 7 }}>
                <ShoppingBag size={16} color="var(--brand)" /> Your Cart &amp; Safety
              </strong>
              <button type="button" className="icon-btn" onClick={() => setMobileCartOpen(false)} aria-label="Close cart">
                <X size={15} />
              </button>
            </div>
            <CartPanel
              user={user}
              cart={cart}
              preview={preview}
              activeOrder={activeOrder}
              busy={busy}
              onUpdateQty={handleUpdateQty}
              onClear={handleClearCart}
              onPreview={async () => {
                setMobileCartOpen(false);
                await handlePreviewCart();
              }}
              onConfirmOrder={async (prev) => {
                setMobileCartOpen(false);
                await handleConfirmPreview(prev);
              }}
              onStartGroupOrder={async (rid) => {
                setMobileCartOpen(false);
                await handleStartGroupOrder(rid);
              }}
              onOpenGroupHub={() => {
                setMobileCartOpen(false);
                setTab('groups');
              }}
              onCancelOrder={handleCancelOrder}
              onAdvanceOrder={handleAdvanceOrder}
            />
          </div>
        </div>
      )}

      {profileOpen && (
        <ProfileDrawer
          user={user}
          onClose={() => setProfileOpen(false)}
          onSaved={(updated) => {
            setUser(updated);
            // Changing address, diet, or allergens invalidates any previous preview cart_hash
            setPreview(null);
            void refreshAll(false);
          }}
        />
      )}

      {activeGroup && (
        <GroupOrderModal
          group={activeGroup}
          onClose={() => setActiveGroup(null)}
          onGroupUpdated={(updated) => {
            setGroupOrders((prev) => prev.map((g) => (g.code === updated.code ? updated : g)));
          }}
          onImported={handleGroupImported}
        />
      )}

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onNavigate={(nextTab) => setTab(nextTab)}
        onNewChat={() => {
          setTab('chat');
          void handleNewChat();
        }}
        onOpenProfile={() => setProfileOpen(true)}
        onCopyMcpConfig={handleCopyMcpConfig}
        onLogout={() => void handleLogout()}
      />
    </div>
  );
}
