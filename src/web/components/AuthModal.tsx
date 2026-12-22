import React, { useEffect, useState } from 'react';
import { CheckCircle2, Flame, ShieldCheck, X } from 'lucide-react';
import { api, setStoredToken } from '../api';
import type { UserProfile } from '../../shared/types';
import { SiteFooter } from './SiteFooter';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'shellfish', 'egg'];

interface AuthModalProps {
  onSuccess: (user: UserProfile, token: string) => void;
  initialMode?: 'login' | 'signup';
  asModal?: boolean;
  onClose?: () => void;
}

export function AuthModal({ onSuccess, initialMode = 'signup', asModal = false, onClose }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState<'veg' | 'jain' | 'eggetarian' | 'nonveg'>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState(500);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (!asModal || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [asModal, onClose]);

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
    <div
      className={asModal ? 'auth-backdrop auth-backdrop--modal' : 'auth-backdrop'}
      onClick={asModal && onClose ? onClose : undefined}
    >
      <div
        className={asModal ? 'auth-split auth-split--modal' : 'auth-split'}
        onClick={asModal ? (e) => e.stopPropagation() : undefined}
      >
        {asModal && onClose && (
          <button type="button" className="icon-btn auth-close-btn" onClick={onClose} aria-label="Close sign in dialog">
            <X size={16} />
          </button>
        )}
        <div className="auth-visual">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 22 }}>
              <div className="brand-icon">
                <Flame size={19} />
              </div>
              <span style={{ fontWeight: 800, fontSize: '1.15rem', letterSpacing: '-0.025em' }}>Twiggy Genie</span>
              <span className="brand-tag">MCP</span>
            </div>
            <h1 style={{ margin: '0 0 10px', fontSize: '2rem', lineHeight: 1.12, letterSpacing: '-0.03em' }}>
              Crave it. Say it.
              <br />
              Ordered safely.
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem', lineHeight: 1.55, margin: 0 }}>
              120 restaurants and 3,000 dishes across 6 Indian cities — exposed over authenticated Streamable HTTP MCP tools with code-enforced diet &amp; allergen guardrails.
            </p>
          </div>

          <div className="auth-art-wrap">
            <img
              src="/assets/hero-genie-bowl.jpg"
              alt="Twiggy Genie floating bowl"
              className="auth-hero-art"
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <CheckCircle2 size={15} color="var(--veg)" /> Allergen &amp; diet traps hard-blocked in code
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <CheckCircle2 size={15} color="var(--veg)" /> Locked confirmation ID + double-check above ₹2,000
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <CheckCircle2 size={15} color="var(--veg)" /> Prompt-injection shield across every restaurant description
            </span>
          </div>
        </div>

        <div className="auth-form-pane">
          <div className="nav-tabs" style={{ marginBottom: 18 }}>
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
                            ? { background: 'var(--veg-soft)', borderColor: 'var(--veg-border)', color: 'var(--veg)' }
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
              <div className="badge badge-danger" style={{ display: 'flex', padding: '8px 10px', marginBottom: 10, borderRadius: 9 }}>
                {error}
              </div>
            )}

            <button className="btn btn-primary" type="submit" disabled={loading} style={{ width: '100%' }}>
              {loading ? 'Please wait…' : mode === 'signup' ? 'Create Account & Start Ordering' : 'Sign In'}
            </button>
          </form>

          <div style={{ margin: '14px 0', textAlign: 'center', fontSize: '0.76rem', color: 'var(--text-subtle)' }}>
            or explore in one click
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
      {!asModal && <SiteFooter variant="auth" />}
    </div>
  );
}
