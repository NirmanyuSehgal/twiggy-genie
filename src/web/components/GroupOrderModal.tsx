import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Trash2, Users, X } from 'lucide-react';
import { api } from '../api';
import type { GroupOrder } from '../../shared/types';

interface GroupOrderModalProps {
  group: GroupOrder;
  onClose: () => void;
  onGroupUpdated?: (group: GroupOrder) => void;
  onImported: (message: string) => void;
}

export function GroupOrderModal({ group: initialGroup, onClose, onGroupUpdated, onImported }: GroupOrderModalProps) {
  const [group, setGroup] = useState<GroupOrder>(initialGroup);
  const [copied, setCopied] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  const shareUrl = `${window.location.origin}/group/${group.code}`;

  useEffect(() => {
    setGroup(initialGroup);
  }, [initialGroup]);

  useEffect(() => {
    const es = new EventSource(`/api/group-orders/${group.code}/stream`);
    es.addEventListener('group_updated', (ev) => {
      try {
        const next = JSON.parse((ev as MessageEvent).data) as GroupOrder;
        setGroup(next);
        onGroupUpdated?.(next);
      } catch {
        // ignore
      }
    });
    return () => es.close();
  }, [group.code, onGroupUpdated]);

  const handleCopy = () => {
    void navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleRemoveItem = async (itemId: string) => {
    setError('');
    try {
      const updated = await api.removeGroupItem(group.code, itemId);
      setGroup(updated);
      onGroupUpdated?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove item');
    }
  };

  const handleCancelGroup = async () => {
    setError('');
    try {
      const updated = await api.cancelGroupOrder(group.code);
      setGroup(updated);
      onGroupUpdated?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel group order');
    }
  };

  const handleImport = async () => {
    setError('');
    setImporting(true);
    try {
      const res = await api.importGroupOrder(group.code);
      const skipNote =
        res.skipped.length > 0
          ? ` (${res.skipped.length} item(s) skipped due to your diet/allergen guardrails)`
          : '';
      onImported(`Imported group order ${group.code} into your cart${skipNote}!`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import group order');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={18} color="var(--brand)" />
            <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>Group Order · {group.code}</div>
            <span
              className={`badge ${
                group.status === 'OPEN' ? 'badge-veg' : group.status === 'CHECKED_OUT' ? 'badge-info' : 'badge-danger'
              }`}
            >
              {group.status.replace('_', ' ')}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 14, padding: 10 }}>
          <img
            src="/assets/group-feast.jpg"
            alt="Friends sharing Indian dishes"
            style={{ width: 76, height: 76, borderRadius: 12, objectFit: 'cover', mixBlendMode: 'multiply', flexShrink: 0 }}
          />
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.45 }}>
            Share this link with friends to add items from <strong>{group.restaurant_name}</strong> live. Updates stream here automatically!
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <input className="input" readOnly value={shareUrl} style={{ flex: 1, fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }} />
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <a href={shareUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }}>
            <ExternalLink size={14} />
          </a>
        </div>

        {error && (
          <div className="badge badge-danger" style={{ display: 'flex', padding: '8px 10px', marginBottom: 12, borderRadius: 9 }}>
            {error}
          </div>
        )}

        <div className="panel-card" style={{ marginBottom: 14 }}>
          <div className="panel-title">
            <span>Items Added ({group.total_items})</span>
            <span style={{ fontFamily: 'var(--font-mono)' }}>₹{group.subtotal}</span>
          </div>
          {group.items.length === 0 ? (
            <div style={{ fontSize: '0.82rem', color: 'var(--text-subtle)', padding: '10px 0' }}>
              Waiting for friends to add dishes… Open the link in another tab to try it live!
            </div>
          ) : (
            group.items.map((item) => (
              <div key={item.id} className="cart-item-row">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className={`diet-dot ${item.veg_type}`} />
                    {item.quantity}× {item.dish_name}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Added by {item.participant_name}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', fontFamily: 'var(--font-mono)' }}>₹{item.line_total}</div>
                  {group.status === 'OPEN' && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      style={{ padding: '4px 6px' }}
                      title="Remove item"
                      onClick={() => handleRemoveItem(item.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {group.status === 'OPEN' && (
            <button type="button" className="btn btn-danger" onClick={handleCancelGroup}>
              Cancel Link
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            disabled={group.status !== 'OPEN' || group.items.length === 0 || importing}
            onClick={handleImport}
          >
            {importing ? 'Importing…' : `Import ${group.total_items} Item(s) into My Cart`}
          </button>
        </div>
      </div>
    </div>
  );
}
