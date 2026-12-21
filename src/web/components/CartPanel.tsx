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
  onCancelOrder,
  onAdvanceOrder,
}: CartPanelProps) {
  const hasItems = Boolean(cart && cart.items.length > 0);
  const budgetPct = cart ? Math.min(100, Math.round((cart.total / Math.max(1, user.default_budget)) * 100)) : 0;

  return (
    <aside className="cart-rail">
      <div className="panel-card">
        <div className="panel-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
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
          <div style={{ textAlign: 'center', padding: '18px 8px', color: 'var(--text-subtle)', fontSize: '0.84rem' }}>
            Your cart is empty.
            <br />
            Ask Genie to find dishes or browse menus.
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>{cart!.restaurant_name}</div>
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
                    {item.added_by ? ` · added by ${item.added_by}` : ''}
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
                  <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>₹{item.line_total}</span>
                </div>
              </div>
            ))}

            {/* Budget bar */}
            <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.73rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                <span>Default budget</span>
                <span style={{ fontWeight: 700, color: cart!.exceeds_default_budget ? 'var(--warn)' : 'var(--veg)' }}>
                  ₹{cart!.total} / ₹{user.default_budget}
                </span>
              </div>
              <div style={{ height: 5, background: 'var(--surface-muted)', borderRadius: 99, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${budgetPct}%`,
                    height: '100%',
                    background: cart!.requires_high_value_confirm
                      ? 'var(--nonveg)'
                      : cart!.exceeds_default_budget
                      ? 'var(--warn)'
                      : 'var(--veg)',
                    transition: 'width 0.2s',
                  }}
                />
              </div>
            </div>

            <div style={{ marginTop: 10, fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                <span>Subtotal</span>
                <span>₹{cart!.subtotal}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                <span>Delivery</span>
                <span>{cart!.delivery_fee === 0 ? 'Free' : `₹${cart!.delivery_fee}`}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                <span>Taxes (5%)</span>
                <span>₹{cart!.taxes}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontWeight: 800,
                  fontSize: '0.94rem',
                  paddingTop: 6,
                  borderTop: '1px solid var(--border)',
                }}
              >
                <span>Total</span>
                <span>₹{cart!.total}</span>
              </div>
            </div>

            {cart!.requires_high_value_confirm && (
              <div
                className="badge badge-warn"
                style={{ display: 'flex', gap: 6, padding: '8px 10px', marginTop: 10, borderRadius: 9, lineHeight: 1.35 }}
              >
                <ShieldAlert size={15} style={{ flexShrink: 0 }} />
                <span>Order exceeds ₹2,000 — requires second explicit confirmation before placing.</span>
              </div>
            )}

            {preview && preview.confirmation_id && (
              <div
                style={{
                  marginTop: 10,
                  padding: '8px 10px',
                  borderRadius: 9,
                  background: 'var(--surface-muted)',
                  fontSize: '0.72rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <span style={{ fontWeight: 700, color: 'var(--text)' }}>Locked confirmation ready</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                  {preview.confirmation_id}
                </span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 12 }}>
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

      {/* Live active order tracker */}
      {activeOrder && (
        <div>
          <div style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
            Live Order Status (SSE)
          </div>
          <OrderTracker order={activeOrder} compact onCancel={onCancelOrder} onAdvance={onAdvanceOrder} />
        </div>
      )}

      {/* Safety summary */}
      <div className="panel-card" style={{ background: '#fcfaf7', padding: 12 }}>
        <div style={{ fontSize: '0.73rem', fontWeight: 800, marginBottom: 6, color: 'var(--text-muted)' }}>
          Active Safety Guardrails
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          <span className="badge badge-veg">Diet: {user.diet}</span>
          {user.allergens.length > 0 ? (
            user.allergens.map((a) => (
              <span key={a} className="badge badge-danger">
                No {a.replace('_', ' ')}
              </span>
            ))
          ) : (
            <span className="badge badge-neutral">No allergen exclusions</span>
          )}
          <span className="badge badge-warn">Confirm &gt; ₹2,000</span>
          <span className="badge badge-info">Injection Shield ON</span>
        </div>
      </div>
    </aside>
  );
}
