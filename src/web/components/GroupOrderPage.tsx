import React, { useEffect, useMemo, useState } from 'react';
import { Flame, Plus, Search, Trash2, Users } from 'lucide-react';
import { api } from '../api';
import type { Dish, GroupOrder, Restaurant } from '../../shared/types';
import { GITHUB_REPO_URL, GitHubLogo, SiteFooter } from './SiteFooter';
import { ThemeToggle } from './ThemeToggle';

const NAME_KEY = 'twiggy_group_friend_name';

export function GroupOrderPage({ code }: { code: string }) {
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) || '');
  const [query, setQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [error, setError] = useState('');
  const [addedMsg, setAddedMsg] = useState('');

  useEffect(() => {
    api
      .getGroupOrder(code)
      .then((res) => {
        setGroup(res.group);
        setRestaurant(res.restaurant);
        setDishes(res.dishes);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Group order not found'));

    const es = new EventSource(`/api/group-orders/${encodeURIComponent(code)}/stream`);
    es.addEventListener('group_updated', (ev) => {
      try {
        setGroup(JSON.parse((ev as MessageEvent).data));
      } catch {
        // ignore
      }
    });
    return () => es.close();
  }, [code]);

  const filteredDishes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dishes.filter((d) => {
      if (vegOnly && d.veg_type !== 'veg') return false;
      if (q && !d.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [dishes, query, vegOnly]);

  const handleNameChange = (val: string) => {
    setName(val);
    localStorage.setItem(NAME_KEY, val);
  };

  const handleAdd = async (dish: Dish) => {
    if (!name.trim()) {
      setError('Enter your name first so your friends know what you added!');
      return;
    }
    setError('');
    try {
      const updated = await api.addGroupItem(code, name.trim(), dish.id, 1);
      setGroup(updated);
      setAddedMsg(`Added ${dish.name} as ${name.trim()}!`);
      setTimeout(() => setAddedMsg(''), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add dish');
    }
  };

  const handleRemove = async (itemId: string) => {
    setError('');
    try {
      const updated = await api.removeGroupItem(code, itemId);
      setGroup(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove dish');
    }
  };

  if (error && !group) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>
        <div className="browse-container" style={{ maxWidth: 640, textAlign: 'center', paddingTop: 60 }}>
          <h2>Group Order Unavailable</h2>
          <p style={{ color: 'var(--text-muted)' }}>{error}</p>
          <a href="/" className="btn btn-primary" style={{ textDecoration: 'none' }}>
            Open Twiggy Genie
          </a>
        </div>
        <SiteFooter variant="page" />
      </div>
    );
  }

  const canEdit = Boolean(group && group.status === 'OPEN' && restaurant?.is_open !== false);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Flame size={18} />
          </div>
          <span>Twiggy Group Order</span>
          <span className="brand-tag">{code.toUpperCase()}</span>
        </div>
        <div className="topbar-right">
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
          <a href="/" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }}>
            Open Genie App
          </a>
        </div>
      </header>

      <div className="browse-container">
        {group && restaurant && (
          <>
            <div className="panel-card" style={{ marginBottom: 16, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 14, alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div className="clay-thumb-frame">
                  <img
                    src="/assets/group-feast.jpg"
                    alt="Group feast"
                    className="clay-thumb-img"
                  />
                </div>
                <div>
                  <h2 style={{ margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Users size={20} color="var(--brand)" />
                    {restaurant.name} ({restaurant.city})
                    <span
                      className={`badge ${
                        group.status === 'OPEN' ? 'badge-veg' : group.status === 'CHECKED_OUT' ? 'badge-info' : 'badge-danger'
                      }`}
                    >
                      {group.status === 'OPEN' && <span className="pulse-dot" />}
                      {group.status.replace('_', ' ')}
                    </span>
                  </h2>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    Hosted by <strong>{group.host_name}</strong> · {group.total_items} item(s) · ₹{group.subtotal}
                    {restaurant.is_open === false && ' · Restaurant closed'}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Your Name:</label>
                <input
                  className="input"
                  placeholder="e.g. Priya"
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                />
              </div>
            </div>

            <div className="filter-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 200px' }}>
                <Search size={15} color="var(--text-subtle)" />
                <input
                  className="input"
                  style={{ width: '100%' }}
                  placeholder="Search dishes in this menu…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <button type="button" className={`chip ${vegOnly ? 'usual' : ''}`} onClick={() => setVegOnly((v) => !v)}>
                Veg Only
              </button>
            </div>

            {error && <div className="badge badge-danger" style={{ marginBottom: 12, padding: '8px 12px' }}>{error}</div>}
            {addedMsg && <div className="badge badge-veg" style={{ marginBottom: 12, padding: '8px 12px' }}>{addedMsg}</div>}

            <div className="group-page-grid">
              <div className="dish-grid">
                {filteredDishes.map((d) => (
                  <div key={d.id} className="dish-card">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className={`diet-dot ${d.veg_type}`} />
                        <strong style={{ fontSize: '0.88rem' }}>{d.name}</strong>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 4 }}>
                        ₹{d.price} · Spice {d.spice_level}/5 {d.jain_friendly ? '· Jain' : ''}
                      </div>
                      {d.allergens.length > 0 && (
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                          {d.allergens.map((a) => (
                            <span key={a} className="badge badge-warn">
                              {a.replace('_', ' ')}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ alignSelf: 'center' }}
                      disabled={!canEdit}
                      onClick={() => handleAdd(d)}
                    >
                      <Plus size={14} /> Add
                    </button>
                  </div>
                ))}
              </div>

              <div className="panel-card" style={{ alignSelf: 'start', position: 'sticky', top: 82 }}>
                <div className="panel-title">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className="pulse-dot" /> Live Group Bag
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)' }}>₹{group.subtotal}</span>
                </div>
                {group.items.length === 0 ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-subtle)' }}>No items added yet!</div>
                ) : (
                  group.items.map((item) => (
                    <div key={item.id} className="cart-item-row">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className={`diet-dot ${item.veg_type}`} />
                          {item.quantity}× {item.dish_name}
                        </div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>by {item.participant_name}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <strong style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}>₹{item.line_total}</strong>
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            style={{ padding: '4px 6px' }}
                            onClick={() => handleRemove(item.id)}
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>
      <SiteFooter variant="page" />
    </div>
  );
}
