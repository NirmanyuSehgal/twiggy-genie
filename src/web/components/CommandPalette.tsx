import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  LogOut,
  MessageSquare,
  Moon,
  Package,
  Plug,
  PlusCircle,
  Search,
  Store,
  Sun,
  Users,
} from 'lucide-react';
import { GITHUB_REPO_URL, GitHubLogo } from './SiteFooter';
import { useTheme } from './ThemeToggle';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: 'chat' | 'browse' | 'groups' | 'orders') => void;
  onNewChat: () => void;
  onOpenProfile: () => void;
  onCopyMcpConfig: () => void;
  onLogout: () => void;
}

interface PaletteItem {
  id: string;
  label: string;
  group: 'Navigate' | 'Actions';
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onNewChat,
  onOpenProfile,
  onCopyMcpConfig,
  onLogout,
}: CommandPaletteProps) {
  const { theme, toggle } = useTheme();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items: PaletteItem[] = useMemo(
    () => [
      {
        id: 'nav-chat',
        label: 'Go to Genie Chat',
        group: 'Navigate',
        hint: 'G C',
        icon: <MessageSquare size={15} />,
        run: () => onNavigate('chat'),
      },
      {
        id: 'nav-browse',
        label: 'Browse Menus & Restaurants',
        group: 'Navigate',
        hint: 'G B',
        icon: <Store size={15} />,
        run: () => onNavigate('browse'),
      },
      {
        id: 'nav-groups',
        label: 'Open Group Orders Hub',
        group: 'Navigate',
        hint: 'G G',
        icon: <Users size={15} />,
        run: () => onNavigate('groups'),
      },
      {
        id: 'nav-orders',
        label: 'View Orders & Live Tracking',
        group: 'Navigate',
        hint: 'G O',
        icon: <Package size={15} />,
        run: () => onNavigate('orders'),
      },
      {
        id: 'act-new-chat',
        label: 'Start New Conversation',
        group: 'Actions',
        icon: <PlusCircle size={15} />,
        run: onNewChat,
      },
      {
        id: 'act-theme',
        label: theme === 'dark' ? 'Switch to Light Mode (Warm Ivory)' : 'Switch to Dark Mode (Roasted Espresso)',
        group: 'Actions',
        icon: theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />,
        run: () => toggle(),
      },
      {
        id: 'act-copy-mcp',
        label: 'Copy MCP Config JSON (Bearer Token)',
        group: 'Actions',
        icon: <Copy size={15} />,
        run: onCopyMcpConfig,
      },
      {
        id: 'act-profile',
        label: 'Open Profile & Safety Guardrails',
        group: 'Actions',
        icon: <Plug size={15} />,
        run: onOpenProfile,
      },
      {
        id: 'act-github',
        label: 'Open GitHub Repository',
        group: 'Actions',
        icon: <GitHubLogo size={15} />,
        run: () => window.open(GITHUB_REPO_URL, '_blank', 'noopener,noreferrer'),
      },
      {
        id: 'act-logout',
        label: 'Sign Out',
        group: 'Actions',
        icon: <LogOut size={15} />,
        run: onLogout,
      },
    ],
    [theme, toggle, onNavigate, onNewChat, onOpenProfile, onCopyMcpConfig, onLogout]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[activeIdx]) {
        e.preventDefault();
        filtered[activeIdx].run();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, activeIdx, onClose]);

  if (!open) return null;

  return (
    <div className="cmd-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="cmd-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-input-row">
          <Search size={16} color="var(--text-subtle)" />
          <input
            ref={inputRef}
            className="cmd-input"
            placeholder="Jump to a view, toggle dark mode, or copy MCP config…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className="cmd-kbd">ESC</kbd>
        </div>

        <div className="cmd-list">
          {filtered.length === 0 ? (
            <div className="cmd-empty">No matching commands for &ldquo;{query}&rdquo;</div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className={`cmd-item ${idx === activeIdx ? 'active' : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  item.run();
                  onClose();
                }}
              >
                <span className="cmd-item-icon">{item.icon}</span>
                <span className="cmd-item-label">{item.label}</span>
                <span className="cmd-item-group">{item.hint || item.group}</span>
              </button>
            ))
          )}
        </div>

        <div className="cmd-footer">
          <span>
            <kbd className="cmd-kbd">↑↓</kbd> navigate · <kbd className="cmd-kbd">↵</kbd> select
          </span>
          <span>Twiggy Genie Command Palette</span>
        </div>
      </div>
    </div>
  );
}
