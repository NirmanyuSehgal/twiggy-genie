import React, { useState } from 'react';
import { Flame, ShieldCheck } from 'lucide-react';
import { api, setStoredToken } from '../api';
import type { UserProfile } from '../../shared/types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'shellfish', 'egg'];

interface AuthModalProps {
  onSuccess: (user: UserProfile, token: string) => void;
}

export function AuthModal({ onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState<'veg' | 'jain' | 'eggetarian' | 'nonveg'>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState(500);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.signup({
              name: name || 'Foodie',
              email,
              password,
              city,
              diet,
              allergens,
              default_budget: budget,
            });
      setStoredToken(res.token);
      onSuccess(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async () => {
    setError('');
    setLoading(true);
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
      onSuccess(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="backdrop">
      <div className="modal">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <div className="brand-icon">
            <Flame size={19} />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.15rem', letterSpacing: '-0.02em' }}>Twiggy Genie</div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              Safe AI food ordering across 6 Indian cities · MCP native
            </div>
          </div>
        </div>

        <div className="nav-tabs" style={{ margin: '16px 0' }}>
          <button
            type="button"
            className={`nav-tab ${mode === 'signup' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setMode('signup')}
          >
            Create Account
          </button>
          <button
            type="button"
            className={`nav-tab ${mode === 'login' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setMode('login')}
          >
            Sign In
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <div className="form-field">
              <label>Full Name</label>
              <input
                className="input"
                placeholder="e.g. Ananya Sharma"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          )}

          <div className="form-field">
            <label>Email</label>
            <input
              className="input"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <label>Password</label>
            <input
              className="input"
              type="password"
              placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={mode === 'signup' ? 6 : 1}
            />
          </div>

          {mode === 'signup' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="form-field">
                  <label>City</label>
                  <select className="input" value={city} onChange={(e) => setCity(e.target.value)}>
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label>Default Budget (₹)</label>
                  <input
                    className="input"
                    type="number"
                    min={100}
                    max={10000}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="form-field">
                <label>Dietary Preference</label>
                <div className="allergen-grid">
                  {(['veg', 'jain', 'eggetarian', 'nonveg'] as const).map((d) => (
                    <button
                      type="button"
                      key={d}
                      className={`allergen-chip ${diet === d ? 'selected' : ''}`}
                      style={
                        diet === d
                          ? { background: 'var(--veg-soft)', borderColor: '#86efac', color: 'var(--veg)' }
                          : undefined
                      }
                      onClick={() => setDiet(d)}
                    >
                      {d === 'nonveg' ? 'Non-Veg' : d.charAt(0).toUpperCase() + d.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-field">
                <label>Allergens (hard-blocked in code)</label>
                <div className="allergen-grid">
                  {ALLERGENS.map((a) => (
                    <button
                      type="button"
                      key={a}
                      className={`allergen-chip ${allergens.includes(a) ? 'selected' : ''}`}
                      onClick={() => toggleAllergen(a)}
                    >
                      {a.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="badge badge-danger" style={{ display: 'flex', padding: '8px 10px', marginBottom: 10, borderRadius: 8 }}>
              {error}
            </div>
          )}

          <button className="btn btn-primary" type="submit" disabled={loading} style={{ width: '100%' }}>
            {loading ? 'Please wait…' : mode === 'signup' ? 'Create Account & Start Ordering' : 'Sign In'}
          </button>
        </form>

        <div style={{ margin: '12px 0', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-subtle)' }}>
          or explore instantly
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          disabled={loading}
          onClick={handleQuickDemo}
          style={{ width: '100%' }}
        >
          <ShieldCheck size={16} color="var(--veg)" />
          Quick Demo (Veg · No Peanuts · Bengaluru)
        </button>
      </div>
    </div>
  );
}
