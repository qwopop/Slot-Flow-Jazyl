"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Dict } from "@/i18n";
import { fmt } from "@/i18n";
import { getAttribution, trackEvent } from "@/lib/attribution";

type PaidPlan = "pro" | "business";

/** Fake-door pricing (#38): a click on a paid plan records intent and offers a short "join the pilot" form. No payment is taken. */
export function PricingTiers({ t, createHref }: { t: Dict["pricing"]; createHref: string }) {
  const [plan, setPlan] = useState<PaidPlan | null>(null);
  const [contact, setContact] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const contactRef = useRef<HTMLInputElement>(null);

  // The form opens below all the cards, which on a phone is off-screen: bring it into view and put the cursor in it (#106).
  useEffect(() => {
    if (!plan) return;
    contactRef.current?.focus();
    contactRef.current?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [plan]);

  function choose(p: PaidPlan) {
    setPlan(p);
    setState("idle");
    trackEvent("pricing_click", p);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!plan) return;
    setState("sending");
    try {
      const res = await fetch("/api/pilot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan, contact, ...getAttribution() }) });
      setState(res.ok ? "done" : "error");
    } catch {
      setState("error");
    }
  }

  const card = "card flex flex-col p-6";
  const list = (items: string[]) => (
    <ul className="mt-4 flex-1 space-y-2 text-sm">
      {items.map((i) => <li key={i} className="flex gap-2"><span className="text-brand" aria-hidden>✓</span>{i}</li>)}
    </ul>
  );
  return (
    <div>
      <div className="grid gap-6 md:grid-cols-3">
        <div className={card}>
          <h3 className="font-medium">{t.free.name}</h3>
          <p className="mt-2 text-4xl font-semibold tracking-[-0.03em]">{t.free.price}</p>
          <p className="mt-1 text-sm text-muted">{t.free.blurb}</p>
          {list(t.free.features)}
          <Link href={createHref} className="btn-primary mt-6">{t.free.cta}</Link>
        </div>
        {(["pro", "business"] as const).map((id) => (
          <div key={id} className={`${card} ${plan === id ? "ring-2 ring-brand" : ""}`}>
            <h3 className="font-medium">{t[id].name}</h3>
            <p className="mt-2 text-4xl font-semibold tracking-[-0.03em]">{t[id].price} <span className="text-sm font-normal text-muted">{t.perMonth}</span></p>
            <p className="mt-1 text-sm text-muted">{t[id].blurb}</p>
            {list(t[id].features)}
            <button type="button" className="btn-secondary mt-6" onClick={() => choose(id)} data-plan={id} aria-pressed={plan === id} aria-controls="pilot-form">{t[id].cta}</button>
          </div>
        ))}
      </div>
      {plan && (
        <form id="pilot-form" onSubmit={submit} className="card mt-6 max-w-xl p-6" aria-live="polite">
          <h3 className="font-medium">{fmt(t.formTitle, { plan: t[plan].name })}</h3>
          {state === "done" ? (
            <p className="mt-3 text-sm text-brand" role="status">{t.thanks}</p>
          ) : (
            <>
              <p className="mt-2 text-sm text-muted">{t.formText}</p>
              <label htmlFor="pilot-contact" className="mt-4 block text-sm font-medium">{t.contactLabel}</label>
              <input id="pilot-contact" ref={contactRef} className="mt-1 w-full rounded-xl border border-line px-4 py-2.5 text-[15px]" value={contact} minLength={3} maxLength={200} required placeholder={t.contactPlaceholder} onChange={(e) => setContact(e.target.value)} />
              {state === "error" && <p className="mt-2 text-sm text-red-600" role="alert">{t.error}</p>}
              <button className="btn-primary mt-4" disabled={state === "sending" || contact.trim().length < 3}>{t.submit}</button>
            </>
          )}
        </form>
      )}
    </div>
  );
}
