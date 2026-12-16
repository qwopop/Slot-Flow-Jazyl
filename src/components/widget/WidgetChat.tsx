"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Dict } from "@/i18n";
import { dropEchoed } from "./pending";

export interface WidgetConfig {
  title: string;
  greeting: string | null;
  color: string;
  position: "left" | "right";
  locale: string;
  active: boolean;
  /** False for agency white-label bots (#216); missing means true (older cached configs). */
  branding?: boolean;
}
interface Msg {
  id: string;
  role: "visitor" | "agent";
  text: string;
  at?: string;
}

/** Black or white text, whichever reads better on the chosen colour. */
function textOn(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.62 ? "#0f172a" : "#ffffff";
}

function loadSession(key: string): string {
  const storeKey = `slotflow_widget_${key}`;
  try {
    const saved = localStorage.getItem(storeKey);
    if (saved && /^[a-zA-Z0-9_-]{16,64}$/.test(saved)) return saved;
    const fresh = crypto.randomUUID();
    localStorage.setItem(storeKey, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID(); // storage blocked: the conversation lasts until the page is closed
  }
}

export function WidgetChat({ widgetKey, initialConfig, strings: s }: { widgetKey: string; initialConfig: WidgetConfig; strings: Dict["widget"] }) {
  const [config, setConfig] = useState(initialConfig);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [pending, setPending] = useState<Msg[]>([]);
  const [waiting, setWaiting] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const session = useRef<string | null>(null);
  const cursor = useRef<string | undefined>(undefined);
  const seen = useRef(new Set<string>());
  const logRef = useRef<HTMLDivElement>(null);
  const fast = useRef(0); // poll quickly until this time (after the visitor wrote something)

  useEffect(() => {
    document.documentElement.lang = config.locale;
  }, [config.locale]);

  const poll = useCallback(async () => {
    if (!session.current) return;
    const q = new URLSearchParams({ session: session.current });
    if (cursor.current) q.set("after", cursor.current);
    try {
      const res = await fetch(`/api/widget/${widgetKey}?${q}`, { cache: "no-store" });
      if (!res.ok) return;
      const d = (await res.json()) as { config: WidgetConfig; messages: Msg[]; waiting: boolean };
      setConfig(d.config);
      setWaiting(d.waiting);
      const fresh = d.messages.filter((m) => !seen.current.has(m.id));
      if (fresh.length) {
        fresh.forEach((m) => seen.current.add(m.id));
        cursor.current = d.messages[d.messages.length - 1].at;
        setMessages((prev) => [...prev, ...fresh]);
        // The server now has these visitor messages: drop their optimistic copies.
        const echoed = fresh.filter((m) => m.role === "visitor").map((m) => m.text);
        if (echoed.length) setPending((prev) => dropEchoed(prev, echoed));
      } else if (d.messages.length) {
        cursor.current = d.messages[d.messages.length - 1].at;
      }
    } catch {
      /* offline: try again on the next tick */
    }
  }, [widgetKey]);

  useEffect(() => {
    session.current = loadSession(widgetKey);
    poll();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stopped) return;
      if (!document.hidden) await poll();
      timer = setTimeout(tick, Date.now() < fast.current ? 1500 : 5000);
    };
    timer = setTimeout(tick, 2000);
    const onVisible = () => !document.hidden && poll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [widgetKey, poll]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, pending.length, waiting]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value || !session.current) return;
    setText("");
    setError(null);
    const tmp: Msg = { id: `tmp-${Date.now()}`, role: "visitor", text: value };
    setPending((p) => [...p, tmp]);
    fast.current = Date.now() + 60_000;
    try {
      const res = await fetch(`/api/widget/${widgetKey}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: session.current, text: value }) });
      if (!res.ok) {
        setPending((p) => p.filter((m) => m.id !== tmp.id));
        setText(value);
        setError(res.status === 429 ? s.tooMany : s.error);
        return;
      }
      setWaiting(true);
      await poll();
    } catch {
      setPending((p) => p.filter((m) => m.id !== tmp.id));
      setText(value);
      setError(s.error);
    }
  }

  const fg = textOn(config.color);
  const all = [...messages, ...pending];

  return (
    <div className="flex h-dvh flex-col bg-white text-slate-900" style={{ ["--wc" as string]: config.color, ["--wf" as string]: fg }}>
      <header className="flex items-center gap-3 px-4 py-3" style={{ background: config.color, color: fg }}>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/20" aria-hidden>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
        </span>
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{config.title}</h1>
        <button type="button" aria-label={s.close} className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/20" onClick={() => window.parent.postMessage({ type: "slotflow:close" }, "*")}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>

      <div ref={logRef} role="log" aria-live="polite" className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain bg-slate-50 px-3 py-4">
        <Bubble role="agent" text={config.greeting || s.defaultGreeting} />
        {all.map((m) => <Bubble key={m.id} role={m.role} text={m.text} color={config.color} fg={fg} />)}
        {waiting && (
          <div className="flex" role="status" aria-label={s.typing}>
            <span className="inline-flex gap-1 rounded-2xl border border-slate-200 bg-white px-3.5 py-3">
              {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${i * 0.15}s` }} />)}
            </span>
          </div>
        )}
      </div>

      <form onSubmit={send} className="border-t border-slate-200 bg-white p-3">
        {!config.active && <p className="mb-2 text-xs text-slate-500">{s.offline}</p>}
        {error && <p className="mb-2 text-xs text-red-600" role="alert">{error}</p>}
        <div className="flex gap-2">
          <label htmlFor="w-msg" className="sr-only">{s.placeholder}</label>
          <input id="w-msg" className="min-w-0 flex-1 rounded-full border border-slate-300 px-4 py-2.5 text-[15px] outline-none focus:border-slate-500" value={text} maxLength={1000} autoComplete="off" placeholder={s.placeholder} onChange={(e) => setText(e.target.value)} />
          <button disabled={!text.trim()} className="rounded-full px-4 text-sm font-semibold disabled:opacity-50" style={{ background: config.color, color: fg }}>{s.send}</button>
        </div>
        {config.branding !== false && (
          <p className="mt-2 text-center text-[11px] text-slate-400">
            <a href={`/${config.locale}?utm_source=widget&utm_medium=referral&utm_campaign=${encodeURIComponent(widgetKey)}`} target="_blank" rel="noopener" className="hover:text-slate-600 hover:underline">{s.madeWith}</a>
          </p>
        )}
      </form>
    </div>
  );
}

function Bubble({ role, text, color, fg }: { role: "visitor" | "agent"; text: string; color?: string; fg?: string }) {
  const mine = role === "visitor";
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[15px] leading-snug ${mine ? "" : "border border-slate-200 bg-white"}`} style={mine ? { background: color, color: fg } : undefined}>
        {text}
      </p>
    </div>
  );
}
