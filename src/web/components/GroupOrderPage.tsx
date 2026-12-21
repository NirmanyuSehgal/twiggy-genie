import React, { useEffect, useState } from 'react';
import { Flame, Plus, Users } from 'lucide-react';
import { api } from '../api';
import type { Dish, GroupOrder, Restaurant } from '../../shared/types';

export function GroupOrderPage({ code }: { code: string }) {
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [name, setName] = useState('');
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

    const es = new EventSource(`/api/group-orders/${code}/stream`);
    es.addEventListener('group_updated', (ev) => {
      try {
        setGroup(JSON.parse((ev as MessageEvent).data));
      } catch {
        // ignore
      }
    });
    return () => es.close();
  }, [code]);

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
      setTimeout(() => setAddedMsg(''), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add dish');
    }
  };

  if (error && !group) {
    return (
      <div className="browse-container" style={{ maxWidth: 640, textAlign: 'center', paddingTop: 60 }}>
        <h2>Group Order Unavailable</h2>
        <p style={{ color: 'var(--text-muted)' }}>{error}</p>
        <a href="/" className="btn btn-primary" style={{ textDecoration: 'none' }}>
          Open Twiggy Genie
        </a>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Flame size={18} />
          </div>
          <span>Twiggy Group Order</span>
          <span className="brand-tag">{code}</span>
        </div>
        <a href="/" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }}>
          Open Genie App
        </a>
      </header>

      <div className="browse-container">
        {group && restaurant && (
          <>
            <div className="panel-card" style={{ marginBottom: 16, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 14, alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <img
                  src="/assets/group-feast.jpg"
                  alt="Group feast"
                  style={{ width: 68, height: 68, borderRadius: 14, objectFit: 'cover', mixBlendMode: 'multiply', border: '1px solid var(--border)', flexShrink: 0 }}
                />
                <div>
                  <h2 style={{ margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Users size={20} color="var(--brand)" />
                    {restaurant.name} ({restaurant.city})
                  </h2>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    Hosted by <strong>{group.host_name}</strong> · Status: <strong>{group.status}</strong> · {group.total_items} item(s) · ₹{group.subtotal}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Your Name:</label>
                <input
                  className="input"
                  placeholder="e.g. Priya"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            </div>

            {error && <div className="badge badge-danger" style={{ marginBottom: 10, padding: '6px 10px' }}>{error}</div>}
            {addedMsg && <div className="badge badge-veg" style={{ marginBottom: 10, padding: '6px 10px' }}>{addedMsg}</div>}

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 320px', gap: 18 }}>
              <div className="dish-grid">
                {dishes.map((d) => (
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
                              {a}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={group.status !== 'OPEN'}
                      onClick={() => handleAdd(d)}
                    >
                      <Plus size={14} /> Add
                    </button>
                  </div>
                ))}
              </div>

              <div className="panel-card" style={{ alignSelf: 'start' }}>
                <div className="panel-title">
                  <span>Live Group Bag</span>
                  <span>₹{group.subtotal}</span>
                </div>
                {group.items.length === 0 ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-subtle)' }}>No items added yet!</div>
                ) : (
                  group.items.map((item) => (
                    <div key={item.id} className="cart-item-row">
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>
                          {item.quantity}× {item.dish_name}
                        </div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>by {item.participant_name}</div>
                      </div>
                      <strong>₹{item.line_total}</strong>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
