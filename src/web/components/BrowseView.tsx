import React, { useEffect, useState } from 'react';
import { ArrowLeft, Clock, Flame, Plus, Search, ShieldCheck, Star, Users } from 'lucide-react';
import { api } from '../api';
import type { Dish, Restaurant, UserProfile } from '../../shared/types';

const CITIES = ['all', 'Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const CUISINES = ['', 'South Indian', 'North Indian', 'Biryani', 'Chinese', 'Street Food', 'Healthy', 'Desserts', 'Seafood'];

interface BrowseViewProps {
  user: UserProfile;
  onCartChanged: () => void;
  onStartGroupOrder: (restaurantId: string) => void;
}

export function BrowseView({ user, onCartChanged, onStartGroupOrder }: BrowseViewProps) {
  const [city, setCity] = useState(user.city);
  const [cuisine, setCuisine] = useState('');
  const [query, setQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(user.diet === 'veg' || user.diet === 'jain');
  const [jainOnly, setJainOnly] = useState(user.diet === 'jain');
  const [openOnly, setOpenOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'rating' | 'eta' | 'price'>('rating');

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);

  useEffect(() => {
    setCity(user.city);
    setVegOnly(user.diet === 'veg' || user.diet === 'jain');
    setJainOnly(user.diet === 'jain');
    setSelectedRest(null);
  }, [user.city, user.diet]);

  const showToast = (text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ text, kind });
    setTimeout(() => setToast(null), 2600);
  };

  useEffect(() => {
    setLoading(true);
    api
      .searchRestaurants({
        city,
        cuisine: cuisine || undefined,
        query: query || undefined,
        veg_only: vegOnly,
        jain_only: jainOnly,
        open_only: openOnly,
        sort_by: sortBy,
        limit: 60,
      })
      .then((res) => setRestaurants(res.restaurants))
      .catch((err) => showToast(err instanceof Error ? err.message : 'Failed to load', 'err'))
      .finally(() => setLoading(false));
  }, [city, cuisine, query, vegOnly, jainOnly, openOnly, sortBy]);

  const openMenu = async (r: Restaurant) => {
    setSelectedRest(r);
    try {
      const res = await api.getMenu(r.id);
      setSelectedRest(res.restaurant);
      setDishes(res.dishes);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load menu', 'err');
    }
  };

  const handleAdd = async (dish: Dish) => {
    try {
      await api.addToCart(dish.id, 1, false);
      showToast(`Added ${dish.name} to cart!`);
      onCartChanged();
    } catch (err) {
      const e = err as Error & { code?: string };
      if (e.code === 'DIFFERENT_RESTAURANT') {
        if (window.confirm(`${e.message}\n\nReplace your cart with ${dish.name}?`)) {
          try {
            await api.addToCart(dish.id, 1, true);
            showToast(`Cart replaced with ${dish.name}!`);
            onCartChanged();
          } catch (replaceErr) {
            showToast(replaceErr instanceof Error ? replaceErr.message : 'Could not replace cart', 'err');
          }
        }
        return;
      }
      showToast(e.message, 'err');
    }
  };

  if (selectedRest) {
    return (
      <div className="browse-container">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedRest(null)}>
            <ArrowLeft size={14} /> Back to Restaurants
          </button>
          {selectedRest.is_open && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onStartGroupOrder(selectedRest.id)}>
              <Users size={14} /> Start Group Order Link
            </button>
          )}
        </div>

        <div className="panel-card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 8 }}>
                {selectedRest.name}
                <span className="badge badge-neutral" style={{ fontFamily: 'var(--font-mono)' }}>{selectedRest.id}</span>
                {!selectedRest.is_open && <span className="badge badge-danger">Closed</span>}
                {selectedRest.injection_detected && (
                  <span className="badge badge-info">
                    <ShieldCheck size={12} /> Injection sanitized
                  </span>
                )}
              </h2>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                {selectedRest.cuisine} · {selectedRest.city} · {selectedRest.open_hours} · {selectedRest.sanitized_description}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <span className="badge badge-veg">
                <Star size={11} /> {selectedRest.rating.toFixed(1)}
              </span>
              {selectedRest.eta_minutes && (
                <span className="badge badge-neutral">
                  <Clock size={11} /> {selectedRest.eta_minutes}m ETA
                </span>
              )}
            </div>
          </div>
        </div>

        {toast && (
          <div className={`badge ${toast.kind === 'ok' ? 'badge-veg' : 'badge-danger'}`} style={{ marginBottom: 12, padding: '8px 12px' }}>
            {toast.text}
          </div>
        )}

        <div className="dish-grid">
          {dishes.map((d) => (
            <div key={d.id} className={`dish-card ${d.safe_for_user === false ? 'unsafe' : ''}`}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className={`diet-dot ${d.veg_type}`} />
                  <strong style={{ fontSize: '0.9rem' }}>{d.name}</strong>
                  {d.jain_friendly && <span className="badge badge-veg">Jain</span>}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  <span style={{ fontWeight: 700, color: 'var(--text)' }}>₹{d.price}</span>
                  <span>
                    <Star size={11} style={{ verticalAlign: 'middle' }} /> {d.rating.toFixed(1)}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                    <Flame size={11} color={d.spice_level >= 4 ? 'var(--brand)' : 'var(--text-subtle)'} />
                    {d.spice_level}/5
                  </span>
                  {d.eta_minutes && <span>{d.eta_minutes}m</span>}
                </div>
                {d.allergens.length > 0 && (
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 5 }}>
                    {d.allergens.map((a) => (
                      <span key={a} className="badge badge-warn">
                        {a.replace('_', ' ')}
                      </span>
                    ))}
                  </div>
                )}
                {d.safe_for_user === false && d.safety_reasons && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--nonveg)', marginTop: 5, fontWeight: 600 }}>
                    Blocked: {d.safety_reasons[0]}
                  </div>
                )}
              </div>
              <button
                type="button"
                className={d.safe_for_user === false || !selectedRest.is_open ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm'}
                style={{ alignSelf: 'center' }}
                disabled={!selectedRest.is_open}
                onClick={() => handleAdd(d)}
              >
                <Plus size={13} /> {d.safe_for_user === false ? 'Blocked' : 'Add'}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="browse-container">
      <div className="filter-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 200px' }}>
          <Search size={16} color="var(--text-subtle)" />
          <input
            className="input"
            style={{ width: '100%' }}
            placeholder="Search restaurants or dishes…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select className="input" value={city} onChange={(e) => setCity(e.target.value)}>
          {CITIES.map((c) => (
            <option key={c} value={c}>
              {c === 'all' ? 'All 6 Cities' : c}
            </option>
          ))}
        </select>
        <select className="input" value={cuisine} onChange={(e) => setCuisine(e.target.value)}>
          {CUISINES.map((c) => (
            <option key={c} value={c}>
              {c || 'All Cuisines'}
            </option>
          ))}
        </select>
        <select className="input" value={sortBy} onChange={(e) => setSortBy(e.target.value as 'rating' | 'eta' | 'price')}>
          <option value="rating">Top Rated</option>
          <option value="eta">Fastest ETA</option>
          <option value="price">Lowest Price</option>
        </select>
        <button type="button" className={`chip ${vegOnly ? 'usual' : ''}`} onClick={() => setVegOnly((v) => !v)}>
          Veg
        </button>
        <button type="button" className={`chip ${jainOnly ? 'usual' : ''}`} onClick={() => setJainOnly((v) => !v)}>
          Jain
        </button>
        <button type="button" className={`chip ${openOnly ? 'usual' : ''}`} onClick={() => setOpenOnly((v) => !v)}>
          Open Only
        </button>
        {!loading && (
          <span className="mono-pill" style={{ marginLeft: 'auto' }}>
            {restaurants.length} {restaurants.length === 1 ? 'venue' : 'venues'}
          </span>
        )}
      </div>

      {toast && (
        <div className={`badge ${toast.kind === 'ok' ? 'badge-veg' : 'badge-danger'}`} style={{ marginBottom: 12, padding: '8px 12px' }}>
          {toast.text}
        </div>
      )}

      {loading ? (
        <div className="rest-grid" aria-label="Loading restaurants">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div key={idx} className="skeleton-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className="skeleton-shimmer" style={{ width: 40, height: 40, borderRadius: 12, flexShrink: 0 }} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="skeleton-shimmer" style={{ height: 14, width: '68%', borderRadius: 6 }} />
                  <div className="skeleton-shimmer" style={{ height: 11, width: '48%', borderRadius: 6 }} />
                </div>
                <div className="skeleton-shimmer" style={{ width: 44, height: 22, borderRadius: 999 }} />
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <div className="skeleton-shimmer" style={{ width: 88, height: 22, borderRadius: 999 }} />
                <div className="skeleton-shimmer" style={{ width: 58, height: 22, borderRadius: 999 }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rest-grid">
          {restaurants.map((r) => (
            <div key={r.id} className={`rest-card ${!r.is_open ? 'closed' : ''}`} onClick={() => openMenu(r)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <div className="rest-monogram">
                    {r.name
                      .split(' ')
                      .slice(0, 2)
                      .map((w) => w[0])
                      .join('')
                      .toUpperCase()}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: '0.96rem', letterSpacing: '-0.015em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.name}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {r.cuisine} · {r.city}
                    </div>
                  </div>
                </div>
                <span className="badge badge-veg">
                  <Star size={11} /> {r.rating.toFixed(1)}
                </span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 'auto' }}>
                {r.is_open ? (
                  <span className="badge badge-neutral">
                    <Clock size={11} /> {r.eta_minutes}m · {r.distance_km}km
                  </span>
                ) : (
                  <span className="badge badge-danger">Closed</span>
                )}
                {r.avg_price && <span className="badge badge-neutral">~₹{r.avg_price}</span>}
                {r.injection_detected && (
                  <span className="badge badge-info" title="Prompt injection detected in raw description and sanitized">
                    <ShieldCheck size={11} /> Shielded
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
