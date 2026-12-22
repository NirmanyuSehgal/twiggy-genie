import React from 'react';
import { Check, FastForward, RotateCcw, XCircle } from 'lucide-react';
import type { Order, OrderStatus } from '../../shared/types';

const STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'PLACED', label: 'Placed' },
  { status: 'ACCEPTED', label: 'Accepted' },
  { status: 'PREPARING', label: 'Preparing' },
  { status: 'OUT_FOR_DELIVERY', label: 'On Way' },
  { status: 'DELIVERED', label: 'Delivered' },
];

interface OrderTrackerProps {
  order: Order;
  compact?: boolean;
  onCancel?: (id: string) => void;
  onAdvance?: (id: string) => void;
  onReorder?: (order: Order) => void;
}

export function OrderTracker({ order, compact = false, onCancel, onAdvance, onReorder }: OrderTrackerProps) {
  const isCancelled = order.status === 'CANCELLED';
  const currentIdx = STEPS.findIndex((s) => s.status === order.status);

  return (
    <div className="panel-card" style={{ padding: compact ? 12 : 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: compact ? '0.84rem' : '0.96rem' }}>
            {order.restaurant_name}
          </div>
          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
            #{order.id} · ₹{order.total} · ETA ~{order.eta_minutes}m
          </div>
        </div>
        <span
          className={`badge ${
            isCancelled
              ? 'badge-danger'
              : order.status === 'DELIVERED'
              ? 'badge-veg'
              : 'badge-info'
          }`}
        >
          {order.status.replace(/_/g, ' ')}
        </span>
      </div>

      {!isCancelled && (
        <div className="stepper">
          {STEPS.map((s, idx) => {
            const done = currentIdx > idx || order.status === 'DELIVERED';
            const active = currentIdx === idx && order.status !== 'DELIVERED';
            return (
              <div key={s.status} className={`step-node ${done ? 'done' : ''} ${active ? 'active' : ''}`}>
                <div className="step-circle">{done && <Check size={10} color="#fff" strokeWidth={3} />}</div>
                <div className="step-label">{s.label}</div>
              </div>
            );
          })}
        </div>
      )}

      {!compact && (
        <div style={{ marginTop: 10, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          {order.items.map((i) => `${i.quantity}× ${i.name}`).join(' · ')}
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
        {!isCancelled && order.status !== 'DELIVERED' && onAdvance && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onAdvance(order.id)}>
            <FastForward size={13} />
            Next Stage
          </button>
        )}
        {order.can_cancel && onCancel && (
          <button type="button" className="btn btn-danger btn-sm" onClick={() => onCancel(order.id)}>
            <XCircle size={13} />
            Cancel
          </button>
        )}
        {!compact && onReorder && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onReorder(order)}>
            <RotateCcw size={13} />
            Order Again
          </button>
        )}
      </div>
    </div>
  );
}
