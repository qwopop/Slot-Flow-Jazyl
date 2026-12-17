"use client";

import { useEffect, useRef, useState } from "react";
import { PriceInput } from "@/components/PriceInput";
import { f, Panel, SaveBar, Toggle, useDash, useLoad, useSaver, type ProjectInfo } from "./shared";

interface PriceRow {
  name: string;
  price: string;
  duration_minutes: number | null;
  description: string;
}
interface FaqRow {
  question: string;
  answer: string;
}

const TIMEZONES = ["Asia/Almaty", "Asia/Aqtobe", "Asia/Aqtau", "Asia/Oral", "Asia/Qyzylorda", "Asia/Tashkent", "Asia/Bishkek", "Europe/Moscow", "Asia/Novosibirsk", "Europe/Minsk", "Asia/Baku", "Asia/Tbilisi", "Asia/Dubai", "Europe/Istanbul", "Europe/London", "UTC"];

/** The fields of the General, Prompt and Business panels, which one PATCH saves together. */
function generalForm(p: ProjectInfo["project"]) {
  return {
    name: p.name,
    description: p.description,
    ui_language: p.ui_language,
    default_reply_language: p.default_reply_language,
    timezone: p.timezone,
    model: p.model,
    tone: p.tone,
    prompt: p.prompt,
    night_behavior: p.night_behavior,
    business_info: { address: "", phone: "", website: "", hours_text: "", payment: "", extra: "", ...p.business_info },
    status: p.status,
    ai_enabled: p.ai_enabled,
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function SettingsTab() {
  const { api, t, info, reload } = useDash();
  const p = info.project;
  const [form, setForm] = useState(() => generalForm(p));
  // What was last loaded or saved, so the page knows when an edit would be lost on reload.
  const [savedForm, setSavedForm] = useState(form);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((s) => ({ ...s, [k]: v }));
  const general = useSaver();

  const prices = useLoad<PriceRow[]>("prices");
  const faq = useLoad<FaqRow[]>("faq");
  const [rows, setRows] = useState<PriceRow[]>([]);
  const [faqs, setFaqs] = useState<FaqRow[]>([]);
  const [srcRows, setSrcRows] = useState<PriceRow[] | null>(null);
  const [srcFaqs, setSrcFaqs] = useState<FaqRow[] | null>(null);
  const [savedRows, setSavedRows] = useState<PriceRow[]>([]);
  const [savedFaqs, setSavedFaqs] = useState<FaqRow[]>([]);
  if (prices.data && prices.data !== srcRows) {
    setSrcRows(prices.data);
    setRows(prices.data);
    setSavedRows(prices.data);
  }
  if (faq.data && faq.data !== srcFaqs) {
    setSrcFaqs(faq.data);
    setFaqs(faq.data);
    setSavedFaqs(faq.data);
  }
  const priceSaver = useSaver();
  const faqSaver = useSaver();

  // Each panel has its own Save, and the one at the bottom of the page saves only the FAQ: an edit made higher up
  // (the AI model, the night behaviour, the business facts) was silently lost on reload. Track what is unsaved,
  // show one bar that saves all of it, and warn before the browser drops it.
  const generalDirty = !same(form, savedForm);
  const pricesDirty = !same(rows, savedRows);
  const faqDirty = !same(faqs, savedFaqs);
  const dirty = generalDirty || pricesDirty || faqDirty;
  const leaving = useRef(false);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (leaving.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const biz = [
    ["address", t.dash.settings.address],
    ["phone", t.dash.settings.phone],
    ["website", t.dash.settings.website],
    ["hours_text", t.dash.settings.hoursText],
    ["payment", t.dash.settings.payment],
    ["extra", t.dash.settings.extra],
  ] as const;

  async function saveGeneral() {
    const sent = form;
    const ok = await general.run(() => api.patch("project", sent));
    if (ok) {
      setSavedForm(sent);
      await reload();
      if (sent.ui_language !== p.ui_language) {
        leaving.current = true;
        window.location.href = window.location.href.replace(/\/(en|kk|ru)\/bot\//, `/${sent.ui_language}/bot/`);
      }
    }
  }

  async function savePrices() {
    const sent = rows;
    if (await priceSaver.run(() => api.put("prices", sent.filter((r) => r.name.trim())))) setSavedRows(sent);
  }

  async function saveFaq() {
    const sent = faqs;
    if (await faqSaver.run(() => api.put("faq", sent.filter((r) => r.question.trim() && r.answer.trim())))) setSavedFaqs(sent);
  }

  async function saveAll() {
    // Lists first: saving the general form can reload the page into another dashboard language.
    if (pricesDirty) await savePrices();
    if (faqDirty) await saveFaq();
    if (generalDirty) await saveGeneral();
  }

  return (
    <div className="space-y-6">
      <Panel title={t.dash.settings.general}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="label" htmlFor="s-name">{t.dash.settings.name}</label>
            <input id="s-name" className="input" value={form.name} maxLength={120} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="s-tone">{t.dash.settings.tone}</label>
            <input id="s-tone" className="input" value={form.tone} placeholder={t.dash.settings.tonePlaceholder} onChange={(e) => set("tone", e.target.value)} />
          </div>
          <div className="md:col-span-2">
            <label className="label" htmlFor="s-desc">{t.dash.settings.description}</label>
            <input id="s-desc" className="input" value={form.description} onChange={(e) => set("description", e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="s-ui">{t.dash.settings.uiLanguage}</label>
            <select id="s-ui" className="input" value={form.ui_language} onChange={(e) => set("ui_language", e.target.value as typeof form.ui_language)}>
              <option value="en">English</option>
              <option value="kk">Қазақша</option>
              <option value="ru">Русский</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="s-reply">{t.dash.settings.replyLanguage}</label>
            <select id="s-reply" className="input" value={form.default_reply_language} onChange={(e) => set("default_reply_language", e.target.value)}>
              <option value="auto">{t.dash.settings.replyAuto}</option>
              <option value="kk">Қазақша</option>
              <option value="ru">Русский</option>
              <option value="en">English</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="s-tz">{t.dash.settings.timezone}</label>
            <select id="s-tz" className="input" value={form.timezone} onChange={(e) => set("timezone", e.target.value)}>
              {[...new Set([form.timezone, ...TIMEZONES])].map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="s-model">{t.dash.settings.model}</label>
            <select id="s-model" className="input" value={form.model} onChange={(e) => set("model", e.target.value)}>
              {info.models.map((m) => (
                <option key={m.id} value={m.id}>{m.label}{!m.free && !p.has_own_api_key ? ` — ${t.dash.settings.modelOwnKeyOnly}` : ""}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-3 md:col-span-2">
            <span className="label">{t.dash.settings.botStatus}</span>
            <Toggle checked={form.status === "active"} onChange={(v) => set("status", v ? "active" : "paused")} label={form.status === "active" ? t.dash.status.active : t.dash.status.paused} />
            <Toggle checked={form.ai_enabled} onChange={(v) => set("ai_enabled", v)} label={t.dash.settings.aiEnabled} />
          </div>
        </div>
        <SaveBar t={t} onSave={saveGeneral} {...general} />
      </Panel>

      <Panel title={t.dash.settings.prompt} hint={t.dash.settings.promptHint}>
        <label htmlFor="s-prompt" className="sr-only">{t.dash.settings.prompt}</label>
        <textarea id="s-prompt" className="input min-h-72 font-mono text-xs leading-relaxed" maxLength={100000} value={form.prompt} onChange={(e) => set("prompt", e.target.value)} />
        <p className="mt-1 text-xs text-muted">{f(t.dash.settings.chars, { n: form.prompt.length.toLocaleString() })}</p>
        <label className="label mt-4" htmlFor="s-night">{t.dash.settings.night}</label>
        <textarea id="s-night" className="input min-h-20" value={form.night_behavior} placeholder={t.dash.settings.nightPlaceholder} onChange={(e) => set("night_behavior", e.target.value)} />
      </Panel>

      <Panel title={t.dash.settings.business}>
        <div className="grid gap-4 md:grid-cols-2">
          {biz.map(([k, l]) => (
            <div key={k} className={k === "extra" ? "md:col-span-2" : ""}>
              <label className="label" htmlFor={`b-${k}`}>{l}</label>
              {k === "extra" ? (
                <textarea id={`b-${k}`} className="input min-h-20" value={form.business_info[k] || ""} onChange={(e) => set("business_info", { ...form.business_info, [k]: e.target.value })} />
              ) : (
                <input id={`b-${k}`} className="input" value={form.business_info[k] || ""} onChange={(e) => set("business_info", { ...form.business_info, [k]: e.target.value })} />
              )}
            </div>
          ))}
        </div>
        <SaveBar t={t} onSave={saveGeneral} {...general} />
      </Panel>

      <Panel title={t.dash.settings.prices} hint={t.dash.settings.pricesHint}>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_9rem_5rem_auto] gap-2">
              <input aria-label={t.create.servicePlaceholder} className="input" placeholder={t.create.servicePlaceholder} value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <PriceInput label={t.create.pricePlaceholder} placeholder="10 000" value={r.price} onChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, price: v } : x)))} />
              <input aria-label={t.dash.settings.duration} className="input" type="number" min={0} placeholder={t.dash.settings.duration} value={r.duration_minutes ?? ""} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, duration_minutes: e.target.value ? Number(e.target.value) : null } : x)))} />
              <button type="button" className="btn-ghost btn-sm" aria-label={t.common.remove} onClick={() => setRows(rows.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
        <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => setRows([...rows, { name: "", price: "", duration_minutes: null, description: "" }])}>+ {t.create.addService}</button>
        <SaveBar t={t} onSave={savePrices} {...priceSaver} />
      </Panel>

      <Panel title={t.dash.settings.faq}>
        <div className="space-y-3">
          {faqs.map((r, i) => (
            <div key={i} className="grid gap-2 rounded-xl bg-slate-50 p-3 md:grid-cols-[1fr_1.5fr_auto]">
              <input aria-label={t.dash.settings.question} className="input" placeholder={t.dash.settings.question} value={r.question} onChange={(e) => setFaqs(faqs.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} />
              <textarea aria-label={t.dash.settings.answer} className="input min-h-10" placeholder={t.dash.settings.answer} value={r.answer} onChange={(e) => setFaqs(faqs.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} />
              <button type="button" className="btn-ghost btn-sm" aria-label={t.common.remove} onClick={() => setFaqs(faqs.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
        <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => setFaqs([...faqs, { question: "", answer: "" }])}>+ {t.dash.settings.addFaq}</button>
        <SaveBar t={t} onSave={saveFaq} {...faqSaver} />
      </Panel>

      {dirty && (
        <div role="status" data-testid="unsaved-bar" className="sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm shadow-lg">
          <span>{t.dash.settings.unsaved}</span>
          <button type="button" className="btn-primary btn-sm ml-auto" onClick={saveAll} disabled={general.saving || priceSaver.saving || faqSaver.saving}>
            {general.saving || priceSaver.saving || faqSaver.saving ? t.common.saving : t.dash.settings.saveAll}
          </button>
        </div>
      )}
    </div>
  );
}
