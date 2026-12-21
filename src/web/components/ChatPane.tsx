import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Flame,
  Mic,
  MicOff,
  PlusCircle,
  Send,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import type { ChatMessage, OrderPreview, ToolTraceItem, UserProfile } from '../../shared/types';
import type { TimeOfDayContext, UserPreferences } from '../api';

function renderInlineMarkdown(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function RichMessage({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="msg-text">
      {lines.map((line, i) =>
        line.trim() === '' ? (
          <div key={i} style={{ height: 6 }} />
        ) : (
          <p key={i}>{renderInlineMarkdown(line)}</p>
        )
      )}
    </div>
  );
}

function ToolTraceAccordion({ items, defaultOpen = false }: { items: ToolTraceItem[]; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  if (!items || items.length === 0) return null;
  const blockedCount = items.filter((i) => i.status === 'blocked').length;

  return (
    <div className="trace-box">
      <button type="button" className="trace-toggle" onClick={() => setOpen((o) => !o)}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Wrench size={12} />
          {items.length} MCP tool call{items.length === 1 ? '' : 's'}
          {blockedCount > 0 && <span className="badge badge-warn">{blockedCount} blocked</span>}
        </span>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </button>
      {open && (
        <div className="trace-list">
          {items.map((t) => (
            <div key={t.id} className={`trace-item ${t.status}`}>
              <div className="trace-head">
                <span className="trace-name">{t.tool}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ color: 'var(--text-subtle)', fontSize: '0.68rem' }}>{t.latency_ms}ms</span>
                  <span className={`trace-status ${t.status}`}>{t.status}</span>
                </div>
              </div>
              <div style={{ color: 'var(--text-muted)' }}>{t.result_summary}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface ChatPaneProps {
  user: UserProfile;
  messages: ChatMessage[];
  streamingText: string;
  streamingTrace: ToolTraceItem[];
  busy: boolean;
  llmMode: string;
  timeOfDay: TimeOfDayContext | null;
  preferences: UserPreferences | null;
  onSend: (text: string) => void;
  onNewChat: () => void;
  onQuickConfirm: (preview: OrderPreview) => void;
}

export function ChatPane({
  user,
  messages,
  streamingText,
  streamingTrace,
  busy,
  llmMode,
  timeOfDay,
  preferences,
  onSend,
  onNewChat,
  onQuickConfirm,
}: ChatPaneProps) {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const lastSpokenIdRef = useRef<string | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, streamingTrace]);

  // Bonus: Voice out (Web Speech Synthesis)
  useEffect(() => {
    if (!ttsEnabled || !('speechSynthesis' in window)) return;
    const lastMsg = messages[messages.length - 1];
    if (lastMsg && lastMsg.role === 'assistant' && lastMsg.id !== lastSpokenIdRef.current) {
      lastSpokenIdRef.current = lastMsg.id;
      const clean = lastMsg.content.replace(/[*`#]/g, '').slice(0, 320);
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = 'en-IN';
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    }
  }, [messages, ttsEnabled]);

  const submit = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setInput('');
    onSend(trimmed);
  };

  // Bonus: Voice in (Web Speech Recognition)
  const toggleMic = () => {
    const SR =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SR) {
      alert('Speech recognition is not supported in this browser. Try Chrome or Edge!');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const recognition = new (SR as new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      start: () => void;
      stop: () => void;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
    })();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput(transcript);
        submit(transcript);
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  const quickChips = [
    ...(timeOfDay?.suggestions || []),
    'Thoda spicy aur sasta veg khana under ₹300',
    'Order 10 paneer biryanis for the office',
  ];

  return (
    <section className="chat-pane">
      <div className="chat-subbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="badge badge-info">
            <Sparkles size={11} /> {timeOfDay?.slot || 'Order'} Mode
          </span>
          <span className="badge badge-neutral" style={{ fontFamily: 'var(--font-mono)' }}>
            MCP · {llmMode}
          </span>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onNewChat}>
          <PlusCircle size={13} /> New Chat
        </button>
      </div>

      <div className="chat-scroll">
        {messages.length === 0 && !busy && (
          <div className="welcome-card">
            <div className="brand-icon" style={{ margin: '0 auto', width: 46, height: 46, borderRadius: 14 }}>
              <Flame size={24} />
            </div>
            <h1>
              {timeOfDay?.greeting || 'Hey'}, {user.name.split(' ')[0]}!
            </h1>
            <p>
              Tell Genie what you're craving in English or Hinglish. Every order passes through Twiggy's live MCP server with{' '}
              <strong>{user.diet}</strong>
              {user.allergens.length > 0 ? ` + no ${user.allergens.join('/')}` : ''} guardrails enforced in code.
            </p>
            <div className="chip-row">
              {preferences?.suggested_reorder && (
                <button
                  type="button"
                  className="chip usual"
                  onClick={() => submit(`Order my usual from ${preferences.suggested_reorder!.restaurant_name}`)}
                >
                  ↺ {preferences.suggested_reorder.message}
                </button>
              )}
              {quickChips.map((chip) => (
                <button key={chip} type="button" className="chip" onClick={() => submit(chip)}>
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, idx) => (
          <div key={m.id} className={`msg-row ${m.role}`}>
            {m.role === 'assistant' && (
              <div className="msg-avatar">
                <Flame size={15} />
              </div>
            )}
            <div className="msg-bubble">
              {m.role === 'assistant' && m.tool_trace && m.tool_trace.length > 0 && (
                <ToolTraceAccordion items={m.tool_trace} />
              )}
              <RichMessage text={m.content} />

              {m.role === 'assistant' && m.preview && idx === messages.length - 1 && (
                <div className={`preview-card ${m.preview.requires_high_value_confirm ? 'high-value' : ''}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong style={{ fontSize: '0.84rem' }}>
                      {m.preview.restaurant_name} · ₹{m.preview.total}
                    </strong>
                    <span className="badge badge-neutral">{m.preview.eta_minutes}m ETA</span>
                  </div>
                  {m.preview.requires_high_value_confirm && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.75rem', color: 'var(--warn)', fontWeight: 700, marginBottom: 8 }}>
                      <ShieldAlert size={13} /> Above ₹2,000 — requires second explicit confirmation
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => onQuickConfirm(m.preview!)}
                    >
                      {m.preview.requires_high_value_confirm
                        ? `Yes, confirm ₹${m.preview.total}`
                        : `Yes, place order (₹${m.preview.total})`}
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => submit('Make it two')}>
                      Make it two
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busy}
                      onClick={() => submit('Swap for something less spicy')}
                    >
                      Less spicy
                    </button>
                  </div>
                </div>
              )}

              {m.role === 'assistant' && m.suggestions && m.suggestions.length > 0 && idx === messages.length - 1 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 9 }}>
                  {m.suggestions.map((s) => (
                    <button key={s} type="button" className="chip" style={{ fontSize: '0.74rem', padding: '4px 10px' }} onClick={() => submit(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div className="msg-row assistant">
            <div className="msg-avatar">
              <Flame size={15} />
            </div>
            <div className="msg-bubble">
              {streamingTrace.length > 0 && <ToolTraceAccordion items={streamingTrace} defaultOpen />}
              {streamingText ? (
                <RichMessage text={streamingText} />
              ) : (
                <span style={{ color: 'var(--text-subtle)', fontSize: '0.86rem' }}>
                  Checking Twiggy MCP tools…
                </span>
              )}
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>

      <div className="composer-wrap">
        <div className="composer-inner">
          <form
            className="composer-box"
            onSubmit={(e) => {
              e.preventDefault();
              submit(input);
            }}
          >
            <input
              className="composer-input"
              placeholder='Ask Genie: "spicy veg under ₹300 in 30 mins, no peanuts" or speak in Hinglish…'
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={busy}
            />
            <button
              type="button"
              className={`icon-btn ${listening ? 'active' : ''}`}
              onClick={toggleMic}
              title={listening ? 'Stop listening' : 'Voice order (Speech-to-Text)'}
            >
              {listening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>
            <button
              type="button"
              className={`icon-btn ${ttsEnabled ? 'active' : ''}`}
              onClick={() => setTtsEnabled((v) => !v)}
              title={ttsEnabled ? 'Mute voice replies' : 'Read replies aloud'}
            >
              {ttsEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
            <button type="submit" className="send-btn" disabled={busy || !input.trim()} title="Send">
              <Send size={16} />
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
