import React from 'react';
import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  Users,
} from 'lucide-react';
import type { CartSummary, Order, OrderPreview, UserProfile } from '../../shared/types';
import { OrderTracker } from './OrderTracker';

interface CartPanelProps {
  user: UserProfile;
  cart: CartSummary | null;
  preview: OrderPreview | null;
  activeOrder: Order | null;
  busy: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onClear: () => void;
  onPreview: () => void;
  onConfirmOrder: (preview: OrderPreview) => void;
  onStartGroupOrder: (restaurantId: string) => void;
  onOpenGroupHub: () => void;
  onCancelOrder: (id: string) => void;
  onAdvanceOrder: (id: string) => void;
}

export function CartPanel({
  user,
  cart,
  preview,
  activeOrder,
  busy,
  onUpdateQty,
  onClear,
  onPreview,
  onConfirmOrder,
  onStartGroupOrder,
  onOpenGroupHub,
  onCancelOrder,
  onAdvanceOrder,
}: CartPanelProps) {
  const hasItems = Boolean(cart && cart.items.length > 0);
  const budgetPct = cart ? Math.min(100, Math.round((cart.total / Math.max(1, user.default_budget)) * 100)) : 0;

  return (
    <aside className="cart-rail">
      <div className="panel-card">
        <div className="panel-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <ShoppingBag size={16} color="var(--brand)" />
            Live Cart
          </span>
          {hasItems && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ padding: '4px 8px' }}
              onClick={onClear}
              title="Clear cart"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>

        {!hasItems ? (
          <div className="empty-art-box">
            <img src="/assets/empty-cart.jpg" alt="Empty tiffin bag" className="empty-art" />
            <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text)', marginBottom: 3 }}>
              Your tiffin bag is empty
            </div>
            <div style={{ color: 'var(--text-subtle)', fontSize: '0.79rem', lineHeight: 1.45, marginBottom: 12 }}>
              Ask Genie to pick a safe meal or browse menus across {user.city}.
            </div>
            <button type="button" className="btn btn-secondary btn-sm" style={{ width: '100%' }} onClick={onOpenGroupHub}>
              <Users size={13} color="var(--brand)" /> Start a Group Order
            </button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontWeight: 800, fontSize: '0.88rem' }}>{cart!.restaurant_name}</div>
              {cart!.eta_minutes && (
                <span className="badge badge-neutral">
                  <Clock size={11} /> {cart!.eta_minutes}m
                </span>
              )}
            </div>

            {cart!.items.map((item) => (
              <div key={item.dish_id} className="cart-item-row">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className={`diet-dot ${item.veg_type}`} />
                    <span style={{ fontWeight: 600, fontSize: '0.82rem', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {item.name}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    ₹{item.unit_price} · Spice {item.spice_level}/5
                    {item.jain_friendly ? ' · Jain' : ''}
                    {item.added_by ? ` · by ${item.added_by}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                  <div className="qty-control">
                    <button type="button" onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}>
                      <Minus size={11} />
                    </button>
                    <span>{item.quantity}</span>
                    <button type="button" onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}>
                      <Plus size={11} />
                    </button>
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.77rem', fontWeight: 700 }}>
                    ₹{item.line_total}
                  </span>
                </div>
              </div>
            ))}

            {/* Budget bar */}
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: 5 }}>
                <span>Default budget</span>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 700,
                    color: cart!.exceeds_default_budget ? 'var(--warn)' : 'var(--veg)',
                  }}
                >
                  ₹{cart!.total} / ₹{user.default_budget}
                </span>
              </div>
              <div style={{ height: 6, background: 'var(--surface-muted)', borderRadius: 99, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${budgetPct}%`,
                    height: '100%',
                    borderRadius: 99,
                    background: cart!.requires_high_value_confirm
                      ? 'var(--nonveg)'
                      : cart!.exceeds_default_budget
                      ? 'var(--warn)'
                      : 'var(--veg)',
                    transition: 'width 0.25s ease',
                  }}
                />
              </div>
            </div>

            <div style={{ marginTop: 11, fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                <span>Subtotal</span>
                <span style={{ fontFamily: 'var(--font-mono)' }}>₹{cart!.subtotal}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                <span>Delivery</span>
                <span style={{ fontFamily: 'var(--font-mono)' }}>
                  {cart!.delivery_fee === 0 ? 'Free' : `₹${cart!.delivery_fee}`}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                <span>Taxes (5%)</span>
                <span style={{ fontFamily: 'var(--font-mono)' }}>₹{cart!.taxes}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontWeight: 800,
                  fontSize: '0.96rem',
                  paddingTop: 7,
                  borderTop: '1px solid var(--border)',
                }}
              >
                <span>Total</span>
                <span style={{ fontFamily: 'var(--font-mono)' }}>₹{cart!.total}</span>
              </div>
            </div>

            {cart!.requires_high_value_confirm && (
              <div
                className="badge badge-warn"
                style={{ display: 'flex', gap: 6, padding: '8px 10px', marginTop: 11, borderRadius: 10, lineHeight: 1.38 }}
              >
                <ShieldAlert size={15} style={{ flexShrink: 0 }} />
                <span>Order exceeds ₹2,000 — requires second explicit confirmation.</span>
              </div>
            )}

            {preview && preview.confirmation_id && (
              <div
                style={{
                  marginTop: 10,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  fontSize: '0.72rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                <span style={{ fontWeight: 700, color: 'var(--text)' }}>Locked confirmation ID</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                  {preview.confirmation_id}
                </span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 13 }}>
              {preview ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => onConfirmOrder(preview)}
                >
                  {preview.requires_high_value_confirm ? (
                    <>
                      <AlertTriangle size={15} /> Double-Confirm ₹{preview.total}
                    </>
                  ) : (
                    `Confirm & Place · ₹${preview.total}`
                  )}
                </button>
              ) : (
                <button type="button" className="btn btn-primary" disabled={busy} onClick={onPreview}>
                  Preview Order
                </button>
              )}
              {cart!.restaurant_id && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onStartGroupOrder(cart!.restaurant_id!)}
                >
                  <Users size={13} /> Invite Friends (Group Order)
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {activeOrder && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 7 }}>
            <span className="pulse-dot" /> Live Order Status (SSE)
          </div>
          <OrderTracker order={activeOrder} compact onCancel={onCancelOrder} onAdvance={onAdvanceOrder} />
        </div>
      )}

      {/* Safety Guardrails card with 3D Clay Shield */}
      <div className="panel-card shield-card">
        <img src="/assets/safe-shield.jpg" alt="Safety guardrails shield" className="shield-art" />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--veg)', marginBottom: 6 }}>
            Safety Guardrails Active
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            <span className="badge badge-veg">Diet: {user.diet}</span>
            {user.allergens.length > 0 ? (
              user.allergens.map((a) => (
                <span key={a} className="badge badge-danger">
                  No {a.replace('_', ' ')}
                </span>
              ))
            ) : (
              <span className="badge badge-neutral">No allergen rules</span>
            )}
            <span className="badge badge-warn">&gt; ₹2,000 gate</span>
            <span className="badge badge-info">Injection Shield</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
