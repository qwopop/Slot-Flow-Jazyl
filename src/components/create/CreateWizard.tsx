"use client";

import { LoadingLogo } from "@/components/site/LoadingLogo";
import { getAttribution } from "@/lib/attribution";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import type { Dict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { makeAdminApi, ApiError } from "@/lib/admin-client";
import { saveBot } from "@/lib/bots-storage";
import { useBrowserValue } from "@/lib/browser-hooks";
import { getCaptchaToken } from "@/lib/captcha-client";
import { TelegramConnect } from "@/components/dashboard/ChannelsTab";
import { downloadLink } from "@/components/dashboard/LinkTab";
import { NotifySetup } from "@/components/dashboard/NotificationsTab";
import { CopyButton, DashCtx, errorText, f, type ProjectInfo } from "@/components/dashboard/shared";
import { TestChat } from "@/components/dashboard/TestChat";
import { PriceInput } from "@/components/PriceInput";
import { InterviewChat, type Profile } from "./InterviewChat";

type Price = { name: string; price: string };

export function CreateWizard({ locale, t, seed, agencyCode }: { locale: Locale; t: Dict; seed?: string; agencyCode?: string }) {
  const c = t.create;
  const [step, setStep] = useState(0);
  const [manual, setManual] = useState(false);
  const [desc, setDesc] = useState("");
  const [website, setWebsite] = useState("");
  const detectedTz = useBrowserValue(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Almaty", "Asia/Almaty");
  const [tzInput, setTz] = useState<string | null>(null);
  const tz = tzInput ?? detectedTz;
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [info, setInfo] = useState<ProjectInfo | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [prices, setPrices] = useState<Price[]>([]);
  const [newName, setNewName] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [tgUser, setTgUser] = useState<string | null>(null);
  const captchaBox = useRef<HTMLDivElement>(null);
  const api = useMemo(() => (token ? makeAdminApi(token) : null), [token]);

  const url = token && typeof window !== "undefined" ? `${window.location.origin}/${locale}/bot/${token}` : "";

  async function reload() {
    if (!api) return;
    setInfo(await api.get<ProjectInfo>("project"));
  }

  async function create(e: React.FormEvent | null, profile?: Profile) {
    e?.preventDefault();
    setErr(null);
    try {
      setBusy(c.captchaWorking);
      const captcha = await getCaptchaToken(captchaBox.current);
      setBusy(c.generating);
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: profile?.business || desc, locale, timezone: tz, captcha, website: profile?.website || website.trim() || undefined, profile, agencyCode, ...getAttribution() }),
      });
      const data = await res.json();
      if (!res.ok) throw new ApiError(res.status, data.error || "error", data.message || "");
      const a = makeAdminApi(data.token);
      const [pi, pr] = await Promise.all([a.get<ProjectInfo>("project"), a.get<{ name: string; price: string }[]>("prices")]);
      saveBot({ token: data.token, name: pi.project.name, createdAt: new Date().toISOString() });
      setToken(data.token);
      setInfo(pi);
      setPrompt(pi.project.prompt);
      setPrices(pr.map((x) => ({ name: x.name, price: x.price })));
      setStep(1);
    } catch (e2) {
      setErr(errorText(t, e2));
    } finally {
      setBusy(null);
    }
  }

  async function saveReview() {
    if (!api) return;
    setErr(null);
    setBusy(t.common.saving);
    try {
      await api.patch("project", { prompt });
      await api.put("prices", prices.filter((p) => p.name.trim()).map((p) => ({ name: p.name.trim(), price: p.price.trim() })));
      await reload();
      setStep(3);
    } catch (e) {
      setErr(errorText(t, e));
    } finally {
      setBusy(null);
    }
  }

  const steps = c.steps;
  const body = (
    <div className={step === 0 && !manual ? "" : "max-w-3xl"}>
      <ol className="mb-8 flex flex-wrap gap-2" aria-label="steps">
        {steps.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className={`chip ${i === step ? "bg-brand text-white" : i < step ? "bg-brand-soft text-brand" : ""}`}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>

      <LoadingLogo label={busy} show={!!busy} size={40} compact className="mb-4 justify-start" />

      {step === 0 && !manual && (
        <>
          <InterviewChat seed={seed} locale={locale} t={t} busy={busy} onCreate={(p) => create(null, p)} onManual={() => setManual(true)} unbranded={!!agencyCode} />
          <div ref={captchaBox} className="mt-4" />
        </>
      )}

      {step === 0 && manual && (
        <form onSubmit={(e) => create(e)} className="card p-6">
          <h2 className="text-xl font-bold">{c.describeTitle}</h2>
          <p className="mt-1 text-sm text-muted">{c.describeHint}</p>
          <label htmlFor="desc" className="sr-only">{c.describeTitle}</label>
          <textarea id="desc" className="input mt-4 min-h-24" required minLength={3} maxLength={500} placeholder={c.describePlaceholder} value={desc} onChange={(e) => setDesc(e.target.value)} />
          <div className="mt-3 flex flex-wrap gap-2">
            {c.examples.map((x) => (
              <button key={x} type="button" className="chip hover:bg-brand-soft" onClick={() => setDesc(x)}>{x}</button>
            ))}
          </div>
          <label className="label mt-4" htmlFor="website">{c.websiteLabel}</label>
          <input id="website" className="input max-w-md" type="text" inputMode="url" autoComplete="url" maxLength={300} placeholder={c.websitePlaceholder} value={website} onChange={(e) => setWebsite(e.target.value)} />
          <p className="mt-1 text-xs text-muted">{c.websiteHint}</p>
          <label className="label mt-4" htmlFor="tz">{c.timezone}</label>
          <input id="tz" className="input max-w-xs" value={tz} onChange={(e) => setTz(e.target.value)} />
          <div ref={captchaBox} className="mt-4" />
          <button className="btn-primary mt-4" disabled={!!busy || desc.trim().length < 3}>{busy || c.generate}</button>
          <button type="button" className="ml-3 mt-4 text-sm text-muted underline-offset-2 hover:text-brand hover:underline" onClick={() => setManual(false)}>{c.interview.chat}</button>
        </form>
      )}

      {step === 1 && token && (
        <div className="card p-6">
          <h2 className="text-xl font-bold">{c.saveTitle}</h2>
          <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm" role="alert">⚠️ {c.saveWarning}</p>
          <code className="input mt-4 block break-all text-xs">{url}</code>
          <div className="mt-3 flex flex-wrap gap-2">
            <CopyButton text={url} label={c.saveCopy} copied={t.common.copied} />
            <button type="button" className="btn-secondary btn-sm" onClick={() => downloadLink(c.linkFileTitle, info?.project.name || "bot", url)}>{c.saveDownload}</button>
          </div>
          <p className="mt-3 text-sm text-muted">{c.savedLocally}</p>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            {c.saveConfirm}
          </label>
          <button type="button" className="btn-primary mt-4" disabled={!confirmed} onClick={() => setStep(2)}>{t.common.next}</button>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6">
          <div className="card p-6">
            <h2 className="text-xl font-medium tracking-[-0.01em]">{c.reviewTitle}</h2>
            <p className="mt-1 text-sm text-muted">{c.reviewHint}</p>
          </div>

          <section className="card overflow-hidden" aria-labelledby="prompt-title">
            <div className="border-b border-line px-6 py-4">
              <h3 id="prompt-title" className="font-medium">{c.promptLabel}</h3>
            </div>
            <div className="p-4">
              <label className="sr-only" htmlFor="prompt">{c.promptLabel}</label>
              <textarea id="prompt" className="input min-h-64 font-mono text-xs leading-relaxed" maxLength={100000} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
            </div>
          </section>

          <section className="card overflow-hidden" aria-labelledby="services-title">
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <h3 id="services-title" className="font-medium">{c.servicesLabel}</h3>
              <span className="text-xs tabular-nums text-muted">{f(c.servicesCount, { n: prices.filter((p) => p.name.trim()).length })}</span>
            </div>
            {prices.length === 0 ? (
              <p className="px-6 py-6 text-sm text-muted">{c.servicesEmpty}</p>
            ) : (
              <>
              <div className="flex items-center gap-2 px-4 pt-3 text-xs text-muted" aria-hidden>
                <span className="flex-1 px-1">{c.servicePlaceholder}</span>
                <span className="w-32 shrink-0 px-1 sm:w-44">{c.pricePlaceholder.split(",")[0]}</span>
                <span className="w-9 shrink-0" />
              </div>
              <ul className="divide-y divide-line">
                {prices.map((p, i) => (
                  <li key={i} className="flex items-center gap-2 px-4 py-3">
                    <input aria-label={c.servicePlaceholder} className="input min-w-0 flex-1" placeholder={c.servicePlaceholder} value={p.name} onChange={(e) => setPrices(prices.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                    <PriceInput label={c.pricePlaceholder} placeholder="10 000" value={p.price} onChange={(v) => setPrices(prices.map((x, j) => (j === i ? { ...x, price: v } : x)))} />
                    <button type="button" className="btn-ghost btn-sm w-9 shrink-0" aria-label={t.common.remove} onClick={() => setPrices(prices.filter((_, j) => j !== i))}>✕</button>
                  </li>
                ))}
              </ul>
              </>
            )}
            <form
              className="flex flex-wrap items-center gap-2 border-t border-line bg-page px-4 py-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newName.trim()) return;
                setPrices([...prices, { name: newName.trim(), price: newPrice }]);
                setNewName("");
                setNewPrice("");
              }}
            >
              <input aria-label={c.servicePlaceholder} className="input min-w-48 flex-1" placeholder={c.servicePlaceholder} value={newName} maxLength={120} onChange={(e) => setNewName(e.target.value)} />
              <PriceInput label={c.pricePlaceholder} placeholder="10 000" value={newPrice} onChange={setNewPrice} />
              <button className="btn-secondary shrink-0" disabled={!newName.trim()}>+ {c.addService}</button>
            </form>
          </section>

          <div className="flex gap-2">
            <button type="button" className="btn-primary" disabled={!!busy} onClick={saveReview}>{busy || t.common.next}</button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="card p-6">
          <h2 className="text-xl font-bold">{c.testTitle}</h2>
          <p className="mb-4 mt-1 text-sm text-muted">{c.testHint}</p>
          <TestChat compact />
          <button type="button" className="btn-primary mt-6" onClick={() => setStep(4)}>{t.common.next}</button>
        </div>
      )}

      {step === 4 && (
        <div className="card p-6">
          <h2 className="mb-4 text-xl font-bold">{c.telegramTitle}</h2>
          {tgUser ? <p className="mb-4 rounded-xl bg-brand-soft p-3 text-sm" role="status">✓ {f(c.telegramConnected, { username: tgUser })}</p> : <TelegramConnect onDone={setTgUser} />}
          <div className="mt-6 flex gap-2">
            <button type="button" className="btn-primary" onClick={() => setStep(5)}>{tgUser ? t.common.next : c.skip}</button>
          </div>
        </div>
      )}

      {step === 5 && (
        <div className="card p-6">
          <h2 className="mb-4 text-xl font-bold">{c.notifyTitle}</h2>
          <NotifySetup />
          <button type="button" className="btn-primary mt-6" onClick={() => setStep(6)}>{t.common.next}</button>
        </div>
      )}

      {step === 6 && token && (
        <div className="card p-6 text-center">
          <h2 className="text-2xl font-bold">🎉 {c.doneTitle}</h2>
          <p className="mt-2 text-muted">{c.doneText}</p>
          <Link className="btn-primary mt-6" href={`/${locale}/bot/${token}`}>{c.openDashboard}</Link>
        </div>
      )}

      {err && <p className="mt-4 text-sm text-danger" role="alert">{err}</p>}
    </div>
  );

  if (!api || !info || !token) return body;
  return <DashCtx.Provider value={{ api, t, locale, token, info, reload, go: () => {} }}>{body}</DashCtx.Provider>;
}
