import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Plus,
  Search,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../api';
import type { GroupOrder, Restaurant, UserProfile } from '../../shared/types';

interface GroupOrdersViewProps {
  user: UserProfile;
  groupOrders: GroupOrder[];
  onCreated: (group: GroupOrder) => void;
  onOpenGroup: (group: GroupOrder) => void;
  onImportGroup: (code: string) => Promise<void>;
  onCancelGroup: (code: string) => Promise<void>;
}

export function GroupOrdersView({
  user,
  groupOrders,
  onCreated,
  onOpenGroup,
  onImportGroup,
  onCancelGroup,
}: GroupOrdersViewProps) {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [query, setQuery] = useState('');
  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState('');
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .searchRestaurants({ city: user.city, open_only: true, limit: 40, sort_by: 'rating' })
      .then((res) => setRestaurants(res.restaurants))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load restaurants'));
  }, [user.city]);

  const filteredRestaurants = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return restaurants.slice(0, 12);
    return restaurants
      .filter((r) => `${r.name} ${r.cuisine} ${r.id}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [restaurants, query]);

  const handleCreate = async (restaurantId: string) => {
    setError('');
    setCreatingId(restaurantId);
    try {
      const group = await api.createGroupOrder(restaurantId);
      onCreated(group);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group order');
    } finally {
      setCreatingId(null);
    }
  };

  const handleCopy = (code: string) => {
    const url = `${window.location.origin}/group/${code}`;
    void navigator.clipboard.writeText(url);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1800);
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError('');
    const raw = joinInput.trim();
    const match = raw.match(/(TWG-[A-Za-z0-9]+)/i) || raw.match(/\/group\/([A-Za-z0-9-]+)/i);
    const code = match?.[1]?.toUpperCase();
    if (!code) {
      setJoinError('Paste a group code like TWG-A1B2C3 or a shared /group/... link.');
      return;
    }
    window.open(`/group/${code}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="browse-container">
      {/* Editorial Hero Banner */}
      <div className="group-hero panel-card">
        <div style={{ minWidth: 0 }}>
          <span className="welcome-eyebrow">
            <Users size={11} /> Shared Link · Live SSE Bag
          </span>
          <h2 style={{ margin: '0 0 8px', fontSize: '1.65rem', letterSpacing: '-0.025em' }}>
            Order together, checkout safely.
          </h2>
          <p style={{ margin: '0 0 16px', color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.5, maxWidth: 520 }}>
            Start a group order from any open restaurant in <strong>{user.city}</strong>, share the link with friends (no login needed), and import everyone&apos;s dishes into your cart — still filtered through your diet &amp; allergen guardrails.
          </p>

          <form onSubmit={handleJoin} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', maxWidth: 460 }}>
            <input
              className="input"
              style={{ flex: '1 1 220px', fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}
              placeholder="Join with code (TWG-...) or link"
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
            />
            <button type="submit" className="btn btn-secondary">
              Join Link <ArrowRight size={14} />
            </button>
          </form>
          {joinError && (
            <div className="badge badge-danger" style={{ marginTop: 8 }}>
              {joinError}
            </div>
          )}
        </div>
        <div className="group-hero-art-wrap">
          <img src="/assets/group-feast.jpg" alt="Friends sharing Indian food bowls" className="group-hero-art" />
        </div>
      </div>

      {error && (
        <div className="badge badge-danger" style={{ marginBottom: 14, padding: '8px 12px' }}>
          {error}
        </div>
      )}

      <div className="group-hub-grid">
        {/* Left: Start New Group Order */}
        <div className="panel-card">
          <div className="panel-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Plus size={16} color="var(--brand)" /> Start a Group Order in {user.city}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 14 }}>
            <Search size={15} color="var(--text-subtle)" />
            <input
              className="input"
              style={{ width: '100%' }}
              placeholder="Search open restaurants…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            {filteredRestaurants.map((r) => (
              <div key={r.id} className="group-rest-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <div className="rest-monogram" style={{ width: 36, height: 36, fontSize: '0.8rem' }}>
                    {r.name
                      .split(' ')
                      .slice(0, 2)
                      .map((w) => w[0])
                      .join('')
                      .toUpperCase()}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.88rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.name}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      <span>{r.cuisine}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                        <Star size={10} /> {r.rating.toFixed(1)}
                      </span>
                      {r.eta_minutes && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                          <Clock size={10} /> {r.eta_minutes}m
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={creatingId === r.id}
                  onClick={() => handleCreate(r.id)}
                >
                  {creatingId === r.id ? 'Creating…' : 'Start Link'}
                </button>
              </div>
            ))}
            {filteredRestaurants.length === 0 && (
              <div style={{ textAlign: 'center', padding: 18, fontSize: '0.83rem', color: 'var(--text-subtle)' }}>
                No open restaurants match &ldquo;{query}&rdquo;.
              </div>
            )}
          </div>
        </div>

        {/* Right: Active & Past Group Orders */}
        <div className="panel-card" style={{ alignSelf: 'start' }}>
          <div className="panel-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Users size={16} color="var(--brand)" /> Your Group Orders ({groupOrders.length})
            </span>
          </div>
          {groupOrders.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '26px 12px', color: 'var(--text-subtle)', fontSize: '0.84rem', lineHeight: 1.5 }}>
              No group orders yet.
              <br />
              Pick a restaurant on the left to generate a shareable link!
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {groupOrders.map((g) => {
                const participants = [...new Set(g.items.map((i) => i.participant_name))];
                const url = `${window.location.origin}/group/${g.code}`;
                return (
                  <div key={g.code} className="group-order-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>{g.restaurant_name}</div>
                        <div className="mono-pill" style={{ display: 'inline-block', marginTop: 4 }}>
                          {g.code}
                        </div>
                      </div>
                      <span
                        className={`badge ${
                          g.status === 'OPEN'
                            ? 'badge-veg'
                            : g.status === 'CHECKED_OUT'
                            ? 'badge-info'
                            : 'badge-danger'
                        }`}
                      >
                        {g.status === 'OPEN' && <span className="pulse-dot" />}
                        {g.status.replace('_', ' ')}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.79rem', color: 'var(--text-muted)', marginTop: 8 }}>
                      <strong>{g.total_items}</strong> item(s) · <strong>₹{g.subtotal}</strong>
                      {participants.length > 0 && ` · with ${participants.join(', ')}`}
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenGroup(g)}>
                        Manage
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleCopy(g.code)}>
                        {copiedCode === g.code ? <Check size={12} /> : <Copy size={12} />}
                        {copiedCode === g.code ? 'Copied' : 'Copy Link'}
                      </button>
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-secondary btn-sm"
                        style={{ textDecoration: 'none' }}
                      >
                        <ExternalLink size={12} /> Open
                      </a>
                      {g.status === 'OPEN' && g.items.length > 0 && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => onImportGroup(g.code)}>
                          Import to Cart
                        </button>
                      )}
                      {g.status === 'OPEN' && (
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => onCancelGroup(g.code)}>
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
