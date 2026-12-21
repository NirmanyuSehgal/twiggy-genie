import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Users, X } from 'lucide-react';
import { api } from '../api';
import type { GroupOrder } from '../../shared/types';

interface GroupOrderModalProps {
  group: GroupOrder;
  onClose: () => void;
  onImported: (message: string) => void;
}

export function GroupOrderModal({ group: initialGroup, onClose, onImported }: GroupOrderModalProps) {
  const [group, setGroup] = useState<GroupOrder>(initialGroup);
  const [copied, setCopied] = useState(false);
  const [importing, setImporting] = useState(false);

  const shareUrl = `${window.location.origin}/group/${group.code}`;

  useEffect(() => {
    const es = new EventSource(`/api/group-orders/${group.code}/stream`);
    es.addEventListener('group_updated', (ev) => {
      try {
        setGroup(JSON.parse((ev as MessageEvent).data));
      } catch {
        // ignore
      }
    });
    return () => es.close();
  }, [group.code]);

  const handleCopy = () => {
    void navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleImport = async () => {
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
      alert(err instanceof Error ? err.message : 'Failed to import group order');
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

        <div className="panel-card" style={{ marginBottom: 14 }}>
          <div className="panel-title">
            <span>Items Added ({group.total_items})</span>
            <span>₹{group.subtotal}</span>
          </div>
          {group.items.length === 0 ? (
            <div style={{ fontSize: '0.82rem', color: 'var(--text-subtle)', padding: '10px 0' }}>
              Waiting for friends to add dishes…
            </div>
          ) : (
            group.items.map((item) => (
              <div key={item.id} className="cart-item-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>
                    {item.quantity}× {item.dish_name}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Added by {item.participant_name}</div>
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>₹{item.line_total}</div>
              </div>
            ))
          )}
        </div>

        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%' }}
          disabled={group.items.length === 0 || importing}
          onClick={handleImport}
        >
          {importing ? 'Importing…' : `Import ${group.total_items} Item(s) into My Cart`}
        </button>
      </div>
    </div>
  );
}
