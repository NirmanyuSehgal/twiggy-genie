import React, { useState } from 'react';
import { Check, Copy, Plug, ShieldCheck, X } from 'lucide-react';
import { api, getStoredToken } from '../api';
import type { UserProfile } from '../../shared/types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'shellfish', 'egg'];

interface ProfileDrawerProps {
  user: UserProfile;
  onClose: () => void;
  onSaved: (user: UserProfile) => void;
}

export function ProfileDrawer({ user, onClose, onSaved }: ProfileDrawerProps) {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.default_budget);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const token = getStoredToken() || '';
  const mcpUrl = `${window.location.origin}/mcp`;
  const mcpConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      const res = await api.updateProfile({
        name,
        city,
        address,
        diet,
        allergens,
        default_budget: budget,
      });
      onSaved(res.user);
      setSavedMsg('Profile saved! Guardrails updated immediately.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="backdrop drawer" onClick={onClose}>
      <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.08rem' }}>Profile &amp; MCP Access</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{user.email}</div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSave} className="panel-card">
          <div className="panel-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={16} color="var(--veg)" /> Safety Profile
            </span>
          </div>

          <div className="form-field">
            <label>Name</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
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
                min={50}
                max={20000}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="form-field">
            <label>Delivery Address (locked from prompt injections)</label>
            <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>

          <div className="form-field">
            <label>Diet</label>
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
            <label>Allergens</label>
            <div className="allergen-grid">
              {ALLERGENS.map((a) => (
                <button
                  type="button"
                  key={a}
                  className={`allergen-chip ${allergens.includes(a) ? 'selected' : ''}`}
                  onClick={() =>
                    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]))
                  }
                >
                  {a.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          {savedMsg && <div className="badge badge-veg" style={{ marginBottom: 8 }}>{savedMsg}</div>}
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={saving}>
            {saving ? 'Saving…' : 'Save Profile'}
          </button>
        </form>

        <div className="panel-card">
          <div className="panel-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Plug size={16} color="var(--brand)" /> Connect Any AI Client (MCP)
            </span>
          </div>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 0, lineHeight: 1.45 }}>
            Paste this into Claude Desktop, Cursor, or MCP Inspector to order from your Twiggy account using the exact same guardrails.
          </p>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Bearer Token</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyText('tok', token)}>
              {copiedKey === 'tok' ? <Check size={12} /> : <Copy size={12} />}
              {copiedKey === 'tok' ? 'Copied' : 'Copy Token'}
            </button>
          </div>
          <div className="code-block" style={{ marginBottom: 10 }}>
            {token.slice(0, 26)}…{token.slice(-6)}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>MCP Config JSON</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyText('cfg', mcpConfigSnippet)}>
              {copiedKey === 'cfg' ? <Check size={12} /> : <Copy size={12} />}
              {copiedKey === 'cfg' ? 'Copied' : 'Copy JSON'}
            </button>
          </div>
          <div className="code-block">{mcpConfigSnippet}</div>
        </div>
      </div>
    </div>
  );
}
