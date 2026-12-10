"use client";

import { useEffect, useRef, useState } from "react";
import { errorText, f, useDash } from "./shared";
import { TraceView } from "./TraceModal";

interface Msg {
  role: "user" | "bot" | "system";
  text: string;
  trace?: Parameters<typeof TraceView>[0]["trace"];
}

function newSession() {
  return Math.random().toString(36).slice(2, 12);
}

/** Simulate a customer; every bot answer shows the tool-call trace. */
export function TestChat({ compact = false }: { compact?: boolean }) {
  const { api, t, info } = useDash();
  const [session, setSession] = useState(newSession);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [openTrace, setOpenTrace] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy]);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setMsgs((m) => [...m, { role: "user", text }]);
    setInput("");
    setBusy(true);
    try {
      const r = await api.post<{ status: string; text?: string; reason?: string; trace?: Msg["trace"] }>("testchat", { session, text });
      if (r.status === "sent" && r.text) {
        setMsgs((m) => [...m, { role: "bot", text: r.text!, trace: r.trace }]);
        if ((r.trace as { toolCalls?: { name: string; result?: { handed_off?: boolean } }[] } | undefined)?.toolCalls?.some((c) => c.name === "handoff_to_human" || c.result?.handed_off)) {
          setMsgs((m) => [...m, { role: "system", text: t.dash.test.handedOff }]);
        }
      } else if (r.status === "human_mode") setMsgs((m) => [...m, { role: "system", text: t.dash.test.handedOff }]);
      else if (r.status === "quota") setMsgs((m) => [...m, { role: "system", text: t.dash.test.quota }]);
      else if (r.status === "blocked") setMsgs((m) => [...m, { role: "system", text: f(t.dash.test.blocked, { reason: r.reason || "" }) }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "system", text: errorText(t, e) }]);
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    await api.post("testchat/reset", { session }).catch(() => {});
    setSession(newSession());
    setMsgs([]);
  }

  return (
    <div className="flex flex-col">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs text-muted">{info.project.name}</p>
        <button type="button" className="btn-ghost btn-sm" onClick={reset}>↺ {t.dash.test.reset}</button>
      </div>
      <div ref={box} className={`${compact ? "h-80" : "h-[28rem]"} space-y-3 overflow-y-auto rounded-xl border border-line bg-slate-50 p-4`} role="log" aria-live="polite">
        {!msgs.length && <p className="text-center text-sm text-muted">{t.dash.test.empty}</p>}
        {msgs.map((m, i) =>
          m.role === "system" ? (
            <p key={i} className="text-center text-xs text-amber-700">{m.text}</p>
          ) : (
            <div key={i} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
              <p className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm ${m.role === "user" ? "bg-brand text-white" : "border border-line bg-white"}`}>{m.text}</p>
              {m.trace && (
                <button type="button" className="mt-1 text-[11px] text-brand hover:underline" onClick={() => setOpenTrace(openTrace === i ? null : i)} aria-expanded={openTrace === i}>
                  {t.dash.dialogs.why}
                </button>
              )}
              {openTrace === i && m.trace && (
                <div className="mt-2 w-full rounded-xl border border-line bg-white p-3"><TraceView trace={m.trace} /></div>
              )}
            </div>
          ),
        )}
        {busy && <p className="text-xs text-muted">…</p>}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <label htmlFor="testchat-input" className="sr-only">{t.dash.test.placeholder}</label>
        <input id="testchat-input" className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t.dash.test.placeholder} maxLength={4000} />
        <button className="btn-primary" disabled={busy || !input.trim()}>{t.common.send}</button>
      </form>
    </div>
  );
}
