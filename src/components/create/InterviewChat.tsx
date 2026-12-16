"use client";

import { useEffect, useRef, useState } from "react";
import type { Dict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { getCaptchaToken } from "@/lib/captcha-client";

export interface Profile {
  business: string;
  name: string;
  services: { name: string; price: string }[];
  hours: string;
  address: string;
  phone: string;
  website: string;
  notes: string;
}

const EMPTY: Profile = { business: "", name: "", services: [], hours: "", address: "", phone: "", website: "", notes: "" };

interface Turn {
  role: "user" | "assistant";
  content: string;
}

const MAX = 16;

/**
 * Onboarding as a conversation: the assistant asks, the owner answers, and the card on the side fills in live.
 * "Create bot" becomes active once the business and at least one service are known.
 */
export function InterviewChat({ seed, locale, t, busy, onCreate, onManual, unbranded }: { seed?: string; locale: Locale; t: Dict; busy: string | null; onCreate: (p: Profile) => void; onManual: () => void; unbranded?: boolean }) {
  const c = t.create.interview;
  const [turns, setTurns] = useState<Turn[]>([{ role: "assistant", content: c.greeting }]);
  const [profile, setProfile] = useState<Profile>(EMPTY);
  const [step, setStep] = useState(0);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const session = useRef<string | null>(null);
  const captchaBox = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  const used = turns.filter((x) => x.role === "user").length;
  const left = Math.max(0, MAX - used);
  const seeded = useRef(false);
  const canCreate = !!profile.business && profile.services.length > 0;

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns, thinking]);

  useEffect(() => {
    // Coming from the landing demo: the business the visitor typed there is the answer to the first question.
    if (seed && !seeded.current) {
      seeded.current = true;
      void send(seed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  async function send(text: string) {
    const msg = text.trim();
    if (!msg || thinking || left === 0) return;
    const next: Turn[] = [...turns, { role: "user", content: msg }];
    setTurns(next);
    setInput("");
    setSuggestions([]);
    setThinking(true);
    setStatus(null);
    try {
      let captcha: string | undefined;
      if (!session.current) {
        setStatus(c.verifying);
        captcha = await getCaptchaToken(captchaBox.current);
        setStatus(null);
      }
      const history = next.slice(1); // the greeting is shown to the owner, the server does not need it
      const res = await fetch("/api/interview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, history, profile, step, session: session.current ?? undefined, captcha }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "error");
      session.current = data.session;
      setProfile(data.profile);
      setStep(data.step);
      setSuggestions(data.suggestions ?? []);
      setTurns((cur) => [...cur, { role: "assistant", content: data.reply }]);
    } catch (e) {
      const m = (e as Error).message;
      setStatus(m === "busy" || m === "rate_limited" ? c.busy : t.common.error);
    } finally {
      setThinking(false);
      field.current?.focus();
    }
  }

  const rows: { k: keyof Profile; v: string }[] = [
    { k: "business", v: profile.business },
    { k: "name", v: profile.name },
    { k: "hours", v: profile.hours },
    { k: "address", v: profile.address },
    { k: "phone", v: profile.phone },
    { k: "website", v: profile.website },
    { k: "notes", v: profile.notes },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="card flex h-[34rem] flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <span className="flex items-center gap-2 text-sm font-medium"><span className="h-2 w-2 rounded-full bg-brand" aria-hidden />{unbranded ? null : "SlotFlow"}</span>
          <span className="text-xs tabular-nums text-muted">{c.left.replace("{n}", String(left))}</span>
        </div>
        <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto px-5 py-4" aria-live="polite">
          {turns.map((x, i) => (
            <p key={i} className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed animate-fade-up ${x.role === "user" ? "ml-auto rounded-br-md bg-brand text-white" : "rounded-bl-md border border-line bg-white"}`}>
              {x.content}
            </p>
          ))}
          {thinking && (
            <span className="inline-flex gap-1 rounded-2xl rounded-bl-md border border-line bg-white px-4 py-3" aria-hidden>
              {[0, 1, 2].map((i) => (
                <span key={i} className="sf-bounce h-1.5 w-1.5 rounded-full bg-muted" style={{ animationDelay: `${i * 0.15}s` }} />
              ))}
            </span>
          )}
        </div>
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-2 px-5 pb-2">
            {suggestions.map((s) => (
              <button key={s} type="button" className="chip transition-colors hover:border-brand hover:text-brand" onClick={() => send(s)}>{s}</button>
            ))}
          </div>
        )}
        <form
          className="flex gap-2 border-t border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <label htmlFor="interview-input" className="sr-only">{c.placeholder}</label>
          <input id="interview-input" ref={field} className="input" autoComplete="off" maxLength={1000} placeholder={c.placeholder} value={input} disabled={thinking || left === 0} onChange={(e) => setInput(e.target.value)} />
          <button className="btn-primary" disabled={thinking || !input.trim() || left === 0}>{c.send}</button>
        </form>
        {status && <p className="px-5 pb-3 text-xs text-muted" role="status">{status}</p>}
        <div ref={captchaBox} className="px-5" />
      </div>

      <aside className="card h-fit p-5" aria-label={c.cardTitle}>
        <h2 className="font-medium">{c.cardTitle}</h2>
        <p className="mt-1 text-xs text-muted">{c.cardHint}</p>
        <dl className="mt-4 space-y-3 text-sm">
          {rows.map(({ k, v }) => (
            <div key={k}>
              <dt className="text-xs text-muted">{c.fields[k as keyof typeof c.fields]}</dt>
              <dd className={v ? "mt-0.5 break-words" : "mt-0.5 text-muted/60"}>{v || c.empty}</dd>
            </div>
          ))}
          <div>
            <dt className="text-xs text-muted">{c.fields.services}</dt>
            {profile.services.length ? (
              <dd className="mt-1 divide-y divide-line rounded-xl border border-line">
                {profile.services.map((s, i) => (
                  <p key={i} className="flex justify-between gap-3 px-3 py-1.5">
                    <span className="min-w-0 break-words">{s.name}</span>
                    <span className="shrink-0 tabular-nums text-muted">{s.price}</span>
                  </p>
                ))}
              </dd>
            ) : (
              <dd className="mt-0.5 text-muted/60">{c.empty}</dd>
            )}
          </div>
        </dl>
        <button type="button" className="btn-primary mt-5 w-full" disabled={!canCreate || !!busy} onClick={() => onCreate(profile)}>
          {busy || c.createCta}
        </button>
        <p className="mt-2 text-xs text-muted">{canCreate ? c.readyHint : c.needMore}</p>
        <button type="button" className="mt-4 text-xs text-muted underline-offset-2 hover:text-brand hover:underline" onClick={onManual}>{c.manual}</button>
      </aside>
    </div>
  );
}
