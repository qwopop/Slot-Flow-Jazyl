"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n";
import { getCaptchaToken } from "@/lib/captcha-client";

interface Turn {
  role: "user" | "assistant";
  content: string;
  hidden?: boolean;
}

const MAX = 8;

function f(s: string, vars: Record<string, string | number>) {
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

/** Landing-page demo: a real chat limited to 8 visitor messages. */
export function DemoWidget({ locale, t, preset }: { locale: Locale; t: Dict; preset?: string }) {
  const initial: Turn[] = preset
    ? [
        { role: "user", content: preset, hidden: true },
        { role: "assistant", content: f(t.demo.presetGreeting, { business: preset }) },
      ]
    : [{ role: "assistant", content: t.demo.greeting }];
  const [turns, setTurns] = useState<Turn[]>(initial);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const session = useRef<string | null>(null);
  const captchaBox = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const used = turns.filter((x) => x.role === "user").length;
  const userMsgs = turns.filter((x) => x.role === "user");
  const business = preset || userMsgs[0]?.content || "";
  const customerMsgs = preset ? userMsgs.filter((x) => !x.hidden) : userMsgs.slice(1);
  const leadRequest = customerMsgs.at(-1)?.content.slice(0, 80) ?? "";
  const leadPhone = userMsgs.map((x) => x.content.match(/\+?\d[\d\s()-]{8,}\d/)?.[0]).find(Boolean);
  const left = Math.max(0, MAX - used);
  const isFirst = !preset && used === 0;

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  async function send(text: string) {
    const msg = text.trim();
    if (!msg || busy || left === 0) return;
    const next: Turn[] = [...turns, { role: "user", content: msg }];
    setTurns(next);
    setInput("");
    setBusy(true);
    setStatus(null);
    try {
      let captcha: string | undefined;
      if (!session.current) {
        setStatus(t.demo.verifying);
        captcha = await getCaptchaToken(captchaBox.current);
        setStatus(null);
      }
      const history = next.filter((x, i) => !(i === 0 && x.role === "assistant" && !preset)).map(({ role, content }) => ({ role, content }));
      const res = await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, history, session: session.current ?? undefined, captcha }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "error");
      session.current = data.session;
      setTurns((cur) => [...cur, { role: "assistant", content: data.text }]);
    } catch (e) {
      setStatus((e as Error).message === "busy" || (e as Error).message === "rate_limited" ? t.demo.busy : t.common.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card flex h-[34rem] flex-col overflow-hidden shadow-[0_24px_48px_-24px_rgba(15,23,42,0.16)]">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden />
          <span className="text-sm font-semibold">{preset || t.demo.title}</span>
        </div>
        <span className="text-xs text-muted" aria-live="polite">{f(t.demo.counter, { n: left })}</span>
      </div>
      {!preset && business && <p className="truncate border-b border-line bg-brand-soft px-5 py-2 text-xs font-medium text-brand">{f(t.demo.botFor, { business })}</p>}
      <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto bg-page px-4 py-4" role="log" aria-live="polite">
        {turns.filter((x) => !x.hidden).map((x, i) => (
          <div key={i} className={`flex ${x.role === "user" ? "justify-end" : "justify-start"}`}>
            <p className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed animate-fade-up ${x.role === "user" ? "rounded-br-md bg-brand text-white" : "rounded-bl-md border border-line bg-white"}`}>
              {x.content}
            </p>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start" aria-label="typing">
            <span className="flex gap-1 rounded-2xl border border-line bg-white px-4 py-3">
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-slate-400" />
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-slate-400 [animation-delay:0.2s]" />
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-slate-400 [animation-delay:0.4s]" />
            </span>
          </div>
        )}
        {status && <p className="text-center text-xs text-muted">{status}</p>}
        <div ref={captchaBox} />
        {left === 0 && (
          <div className="rounded-2xl border border-brand/30 bg-brand-soft p-4 text-sm">
            <p className="mb-3">{t.demo.limitReached}</p>
            <Link href={`/${locale}/create`} className="btn-primary">{t.demo.createCta}</Link>
          </div>
        )}
      </div>
      {isFirst && (
        <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3">
          <span className="w-full text-xs text-muted">{t.demo.chipsTitle}</span>
          {t.demo.chips.map((c) => (
            <button key={c} type="button" onClick={() => send(c)} className="chip hover:border-brand hover:text-brand">
              {c}
            </button>
          ))}
        </div>
      )}
      <form
        className="flex gap-2 border-t border-line bg-white p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <label className="sr-only" htmlFor={`demo-input-${preset ? "n" : "l"}`}>{isFirst ? t.demo.placeholderBusiness : t.demo.placeholderCustomer}</label>
        <input
          id={`demo-input-${preset ? "n" : "l"}`}
          className="input"
          value={input}
          maxLength={500}
          disabled={busy || left === 0}
          onChange={(e) => setInput(e.target.value)}
          placeholder={isFirst ? t.demo.placeholderBusiness : t.demo.placeholderCustomer}
        />
        <button className="btn-primary" disabled={busy || left === 0 || !input.trim()}>{t.common.send}</button>
      </form>
      {customerMsgs.length > 0 && (
        <div className="animate-fade-up border-t border-line bg-white px-5 py-3 text-xs">
          <p className="font-medium text-brand">{t.demo.leadTitle}</p>
          <p className="mt-1 truncate"><span className="text-muted">{t.demo.leadRequest}: </span>{leadRequest}</p>
          {leadPhone && <p className="truncate"><span className="text-muted">{t.demo.leadPhone}: </span>{leadPhone}</p>}
        </div>
      )}
      {business && !preset && (
        <div className="border-t border-line bg-white p-3">
          <Link href={`/${locale}/create?business=${encodeURIComponent(business.slice(0, 200))}`} className="btn-primary w-full">{t.demo.build}</Link>
        </div>
      )}
      <p className="border-t border-line bg-white px-4 py-2 text-[11px] text-muted">{t.demo.pricesNote}</p>
    </div>
  );
}
