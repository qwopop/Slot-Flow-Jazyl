import Link from "next/link";
import { DemoWidget } from "@/components/landing/DemoWidget";
import { IntegrationsGrid } from "@/components/landing/IntegrationsGrid";
import { NightCounter, PlatformStats } from "@/components/landing/NightCounter";
import { ThreeSteps } from "@/components/landing/ThreeSteps";
import { FEATURED_NICHES } from "@/content/niches";
import { isLocale, type Locale } from "@/i18n/config";
import { fmt, getDict } from "@/i18n";
import { SITE } from "@/lib/site";

function ChannelIcons() {
  return (
    <div className="flex items-center gap-2" aria-hidden>
      <span className="grid h-8 w-8 place-items-center rounded-full bg-[#25D366] text-white">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.3 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg>
      </span>
      <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-tr from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>
      </span>
      <span className="grid h-8 w-8 place-items-center rounded-full bg-[#229ED9] text-white">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M21.9 4.3 18.7 19.5c-.2 1.1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.4-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.3 13.2l-4.8-1.5c-1-.3-1.1-1 .2-1.5L20.5 3c.9-.3 1.6.2 1.4 1.3z"/></svg>
      </span>
    </div>
  );
}

function Section({ id, eyebrow, title, subtitle, children, className = "" }: { id?: string; eyebrow?: string; title: string; subtitle?: string; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={`container-x scroll-mt-20 py-16 sm:py-20 ${className}`} aria-labelledby={id ? `${id}-title` : undefined}>
      <div className="mb-10 max-w-3xl">
        {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
        <h2 id={id ? `${id}-title` : undefined} className="h2">{title}</h2>
        {subtitle && <p className="mt-4 text-lg text-muted">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

export default async function Landing({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  const locale = (isLocale(lang) ? lang : "en") as Locale;
  const t = getDict(locale);
  const h = (p: string) => `/${locale}${p}`;
  const quota = Number(process.env.DAILY_AI_REPLY_QUOTA || 200);

  const jsonLd = [
    { "@context": "https://schema.org", "@type": "Organization", name: SITE.company, url: SITE.url, logo: `${SITE.url}/icon.svg` },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      inLanguage: locale,
      mainEntity: t.faq.items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
    },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      {/* 1. Hero */}
      <section className="container-x grid items-center gap-12 pb-10 pt-12 sm:pt-20 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <ChannelIcons />
            <span className="chip">{t.hero.badge}</span>
          </div>
          <h1 className="text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
            {t.hero.title} <span className="text-brand">{t.hero.titleAccent}</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-muted">{t.hero.subtitle}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={h("/create")} className="btn-primary px-7 py-3.5 text-base">{t.hero.ctaCreate}</Link>
            <a href="#demo" className="btn-secondary px-7 py-3.5 text-base">{t.hero.ctaDemo}</a>
          </div>
          <p className="mt-4 text-sm text-muted">{t.hero.note}</p>
          <a href="#chatgpt" className="mt-3 inline-block text-sm font-semibold text-brand hover:underline">{t.hero.chatgptLink}</a>
        </div>
        <div className="card relative mx-auto w-full max-w-md p-5 shadow-2xl shadow-slate-300/50" aria-hidden>
          <div className="mb-4 flex items-center gap-3 border-b border-line pb-3">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand">S</span>
            <div>
              <p className="text-sm font-semibold">Smile Dental</p>
              <p className="text-xs text-emerald-600">online</p>
            </div>
          </div>
          <div className="space-y-3">
            <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-sm text-white">{t.hero.chatPreviewCustomer}</p>
            <p className="max-w-[90%] rounded-2xl rounded-bl-md border border-line bg-slate-50 px-4 py-2.5 text-sm animate-fade-up [animation-delay:0.6s]">{t.hero.chatPreviewBot}</p>
            <p className="text-right text-[11px] text-muted">{t.hero.chatPreviewTime}</p>
          </div>
        </div>
      </section>

      {/* 2. Live counter */}
      <div className="container-x">
        <NightCounter t={t} locale={locale} />
      </div>

      {/* 3. Interactive demo */}
      <Section id="demo" eyebrow={t.demo.eyebrow} title={t.demo.title} subtitle={t.demo.subtitle}>
        <div className="mx-auto max-w-2xl">
          <DemoWidget locale={locale} t={t} />
        </div>
      </Section>

      {/* 4. Platform numbers (real data, no testimonials) */}
      <section className="container-x py-10" aria-labelledby="numbers-title">
        <div className="rounded-[2rem] bg-ink px-6 py-12 text-white sm:px-12">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">{t.proof.eyebrow}</p>
          <h2 id="numbers-title" className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{t.proof.title}</h2>
          <p className="mt-3 max-w-2xl text-slate-300">{t.proof.subtitle}</p>
          <div className="mt-8">
            <PlatformStats t={t} locale={locale} dark />
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={h("/create")} className="btn bg-white text-ink hover:bg-emerald-50">{t.common.createBot}</Link>
            <a href="#demo" className="btn border border-white/25 text-white hover:bg-white/10">{t.common.tryDemo}</a>
          </div>
        </div>
      </section>

      {/* 6. ChatGPT / Claude */}
      <Section id="chatgpt" eyebrow={t.chatgpt.eyebrow} title={t.chatgpt.title} subtitle={t.chatgpt.subtitle}>
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="card space-y-3 p-5" aria-hidden>
            <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-slate-800 px-4 py-2.5 text-sm text-white animate-fade-up">{t.chatgpt.mockUser}</p>
            <p className="max-w-[85%] rounded-2xl rounded-bl-md border border-line bg-slate-50 px-4 py-2.5 text-sm animate-fade-up [animation-delay:0.8s]">{t.chatgpt.mockAssistant}</p>
            <div className="rounded-xl border border-brand/30 bg-brand-soft p-4 animate-fade-up [animation-delay:1.4s]">
              <p className="mb-2 text-xs font-bold uppercase text-brand">{t.chatgpt.resultTitle}</p>
              <ul className="space-y-1 text-sm">
                {t.chatgpt.checklist.map((c) => (
                  <li key={c}>✓ {c}</li>
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              {t.chatgpt.chips.map((c) => (
                <span key={c} className="chip">{c}</span>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-3 font-bold">{t.chatgpt.commandsTitle}</h3>
            <ul className="mb-6 grid gap-2 sm:grid-cols-2">
              {t.chatgpt.commands.map((c) => (
                <li key={c} className="card px-4 py-3 text-sm">“{c}”</li>
              ))}
            </ul>
            <ul className="mb-6 space-y-2 text-sm">
              {t.chatgpt.bullets.map((b) => (
                <li key={b} className="flex gap-2"><span className="text-brand">●</span>{b}</li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-3">
              <Link href={h("/docs#mcp")} className="btn-primary">{t.chatgpt.connect}</Link>
              <Link href={h("/docs/guide#chatgpt")} className="btn-secondary">▶ {t.chatgpt.video}</Link>
            </div>
          </div>
        </div>
      </Section>

      {/* 7. Works for three */}
      <Section id="features" eyebrow={t.three.eyebrow} title={t.three.title}>
        <ThreeSteps steps={t.three.cards} messages={t.three.timeline} items={t.three.ownerItems} labels={{ phoneName: t.three.phoneName, typing: t.three.typing, pause: t.three.pause, resume: t.three.resume, panelTitle: t.three.ownerTitle, dayGap: t.three.dayGap, reminder: t.three.reminder, placeholder: t.three.placeholder }} />
      </Section>

      {/* 8. Integrations */}
      <Section eyebrow={t.integrations.eyebrow} title={t.integrations.title} subtitle={t.integrations.subtitle}>
        <IntegrationsGrid items={t.integrations.items} availableLabel={t.integrations.available} soonLabel={t.integrations.soon} />
        <Link href={h("/create")} className="btn-primary mt-8">{t.integrations.cta}</Link>
      </Section>

      {/* 9. Niches */}
      <Section id="niches" eyebrow={t.nichesSection.eyebrow} title={t.nichesSection.title} subtitle={t.nichesSection.subtitle}>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURED_NICHES.map((n) => (
            <li key={n.slug}>
              <Link href={h(`/for/${n.slug}`)} className="card block h-full p-5 transition hover:-translate-y-0.5 hover:border-brand">
                <h3 className="font-bold">{n.name[locale]}</h3>
                <p className="mt-2 line-clamp-3 text-sm text-muted">{n.tagline?.[locale]}</p>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href={h("/for")} className="btn-secondary">{t.common.allNiches}</Link>
          <Link href={h("/create")} className="btn-primary">{t.nichesSection.cta}</Link>
        </div>
      </Section>

      {/* 10. Free for everyone */}
      <Section id="free" eyebrow={t.free.eyebrow} title={t.free.title} subtitle={t.free.subtitle}>
        <div className="card grid gap-8 p-8 md:grid-cols-2">
          <div>
            <h3 className="mb-4 font-bold">{t.free.includedTitle}</h3>
            <ul className="space-y-2 text-sm">
              {t.free.included.map((i) => (
                <li key={i} className="flex gap-2"><span className="text-brand">✓</span>{i}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl bg-slate-50 p-6">
            <p className="text-5xl font-extrabold text-brand">0 ₸</p>
            <h3 className="mt-4 font-bold">{t.free.fairTitle}</h3>
            <p className="mt-2 text-sm text-muted">{fmt(t.free.fairText, { quota })}</p>
            <Link href={h("/create")} className="btn-primary mt-6">{t.free.cta}</Link>
          </div>
        </div>
      </Section>

      {/* 11. FAQ */}
      <Section id="faq" eyebrow={t.faq.eyebrow} title={t.faq.title}>
        <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-white">
          {t.faq.items.map((f) => (
            <details key={f.q} className="group px-6 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold focus-visible:outline-2 focus-visible:outline-brand">
                {f.q}
                <span className="text-xl text-brand transition group-open:rotate-45" aria-hidden>+</span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </Section>

      {/* 12. Final CTA */}
      <section className="container-x py-12">
        <div className="grid items-center gap-8 overflow-hidden rounded-[2rem] bg-ink p-8 text-white sm:p-12 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-extrabold sm:text-4xl">{t.finalCta.title}</h2>
            <p className="mt-4 text-slate-300">{t.finalCta.subtitle}</p>
            <Link href={h("/create")} className="btn mt-8 bg-white px-7 py-3.5 text-base text-ink hover:bg-brand-soft">{t.finalCta.cta}</Link>
          </div>
          <div role="img" aria-label={t.finalCta.screenshotAlt} className="rounded-2xl bg-white p-3 text-ink shadow-2xl">
            <div className="grid grid-cols-[7rem_1fr] gap-3 text-[11px]">
              <div className="space-y-1.5 rounded-xl bg-slate-50 p-2">
                {[t.dash.nav.dialogs, t.dash.nav.leads, t.dash.nav.settings, t.dash.nav.knowledge, t.dash.nav.test, t.dash.nav.analytics].map((n, i) => (
                  <div key={n} className={`truncate rounded-md px-2 py-1 ${i === 0 ? "bg-brand text-white" : "text-muted"}`}>{n}</div>
                ))}
              </div>
              <div className="space-y-2">
                {["Aigerim · +7 701…", "Daniyar", "Олег · запись 17:30"].map((n, i) => (
                  <div key={n} className="flex items-center justify-between rounded-lg border border-line px-2 py-1.5">
                    <span className="truncate">{n}</span>
                    {i === 0 && <span className="rounded-full bg-brand-soft px-1.5 text-[9px] font-bold text-brand">lead</span>}
                  </div>
                ))}
                <div className="rounded-lg bg-slate-50 p-2 text-muted">{t.hero.chatPreviewBot}</div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
