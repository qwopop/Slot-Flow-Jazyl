import Link from "next/link";
import { Attribution } from "@/components/landing/Attribution";
import { ContactCard } from "@/components/landing/ContactCard";
import { FaqItem } from "@/components/landing/FaqItem";
import { DemoWidget } from "@/components/landing/DemoWidget";
import { IntegrationsGrid } from "@/components/landing/IntegrationsGrid";
import { NightCounter, PlatformStats } from "@/components/landing/NightCounter";
import { NightHero } from "@/components/landing/NightHero";
import { PricingTiers } from "@/components/landing/PricingTiers";
import { ThreeSteps } from "@/components/landing/ThreeSteps";
import { FEATURED_NICHES } from "@/content/niches";
import { isLocale, type Locale } from "@/i18n/config";
import { fmt, getDict } from "@/i18n";
import { SITE } from "@/lib/site";

function Tick() {
  return (
    <svg className="mt-0.5 shrink-0 text-brand" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
  );
}

function StripIcon({ i }: { i: number }) {
  const p = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (i === 0) return <svg {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>;
  if (i === 1) return <svg {...p}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18M9 15l2 2 4-4" /></svg>;
  return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
}

function Section({ id, eyebrow, title, subtitle, children, className = "" }: { id?: string; eyebrow?: string; title: string; subtitle?: string; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={`container-x scroll-mt-20 py-16 sm:py-24 ${className}`} aria-labelledby={id ? `${id}-title` : undefined}>
      <div className="mb-12 max-w-3xl">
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
    { "@context": "https://schema.org", "@type": "Organization", name: SITE.company, url: SITE.url, logo: `${SITE.url}/logo-512.png` },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      inLanguage: locale,
      mainEntity: t.faq.items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
    },
  ];

  return (
    <>
      <Attribution />
      {/* nosemgrep: slotflow-no-raw-html -- JSON-LD built from our own data, "<" is escaped so it cannot close the tag */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      {/* 1. Hero: the city falls asleep, the bot keeps answering (#257) */}
      <NightHero t={t} createHref={h("/create")} />
      {/* The three cards that sat under the earlier hero, unchanged (#259) */}
      <section className="container-x pb-6 pt-12 sm:pt-16">
        <ul className="grid divide-y divide-line border-y border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {t.hero.strip.map((s, i) => (
            <li key={s.title} className="flex items-start gap-4 px-0 py-6 sm:px-8 sm:first:pl-0 sm:last:pr-0">
              <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand" aria-hidden>
                <StripIcon i={i} />
              </span>
              <div>
                <p className="font-medium">{s.title}</p>
                <p className="mt-1 text-sm text-muted">{s.text}</p>
              </div>
            </li>
          ))}
        </ul>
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
        <div className="rounded-3xl bg-ink px-6 py-12 text-white sm:px-12">
          <p className="text-sm font-medium text-emerald-300">{t.proof.eyebrow}</p>
          <h2 id="numbers-title" className="mt-2 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">{t.proof.title}</h2>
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
            <p className="max-w-[85%] rounded-2xl rounded-bl-md border border-line bg-page px-4 py-2.5 text-sm animate-fade-up [animation-delay:0.8s]">{t.chatgpt.mockAssistant}</p>
            <div className="rounded-xl border border-brand/30 bg-brand-soft p-4 animate-fade-up [animation-delay:1.4s]">
              <p className="mb-2 text-sm font-medium text-brand">{t.chatgpt.resultTitle}</p>
              <ul className="space-y-1 text-sm">
                {t.chatgpt.checklist.map((c) => (
                  <li key={c} className="flex gap-2"><Tick />{c}</li>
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
            <h3 className="mb-3 font-medium">{t.chatgpt.commandsTitle}</h3>
            <ul className="mb-6 grid gap-2 sm:grid-cols-2">
              {t.chatgpt.commands.map((c) => (
                <li key={c} className="card px-4 py-3 text-sm">“{c}”</li>
              ))}
            </ul>
            <ul className="mb-6 space-y-2 text-sm">
              {t.chatgpt.bullets.map((b) => (
                <li key={b} className="flex gap-2"><Tick />{b}</li>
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
        <ul className="grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURED_NICHES.map((n) => (
            <li key={n.slug}>
              <Link href={h(`/for/${n.slug}`)} className="group block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand">
                <span className="block aspect-[4/3] overflow-hidden rounded-2xl bg-line">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/niches/${n.slug}.jpg`} alt="" loading="lazy" width={614} height={454} className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]" />
                </span>
                <h3 className="mt-4 text-lg font-medium leading-snug tracking-[-0.01em]">
                  <span className="box-decoration-clone bg-[linear-gradient(var(--color-brand),var(--color-brand))] bg-[length:0%_2px] bg-[position:50%_100%] bg-no-repeat pb-1 transition-[background-size,color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:bg-[length:100%_2px] group-hover:text-brand group-focus-visible:bg-[length:100%_2px] group-focus-visible:text-brand">{n.name[locale]}</span>
                </h3>
                <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-muted">{n.tagline?.[locale]}</p>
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
            <h3 className="mb-4 font-medium">{t.free.includedTitle}</h3>
            <ul className="space-y-2 text-sm">
              {t.free.included.map((i) => (
                <li key={i} className="flex gap-2"><Tick />{i}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl bg-page p-6">
            <p className="text-5xl font-semibold tracking-[-0.03em] text-brand">0 ₸</p>
            <h3 className="mt-4 font-medium">{t.free.fairTitle}</h3>
            <p className="mt-2 text-sm text-muted">{fmt(t.free.fairText, { quota })}</p>
            <Link href={h("/create")} className="btn-primary mt-6">{t.free.cta}</Link>
          </div>
        </div>
      </Section>

      {/* 10b. Plans: fake-door pricing with intent tracking (#38) */}
      <Section id="plans" eyebrow={t.pricing.eyebrow} title={t.pricing.title} subtitle={t.pricing.subtitle}>
        <PricingTiers t={t.pricing} createHref={h("/create")} />
      </Section>

      {/* 11. FAQ */}
      <Section id="faq" eyebrow={t.faq.eyebrow} title={t.faq.title}>
        <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-white">
          {t.faq.items.map((f) => (
            <FaqItem key={f.q} icon={f.icon} question={f.q} answer={f.a} />
          ))}
        </div>
      </Section>

      <ContactCard t={t} />

      {/* 12. Final CTA */}
      <section className="container-x py-12">
        <div className="grid items-center gap-8 overflow-hidden rounded-3xl bg-ink p-8 text-white sm:p-12 lg:grid-cols-2">
          <div>
            <h2 className="text-balance text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">{t.finalCta.title}</h2>
            <p className="mt-4 text-slate-300">{t.finalCta.subtitle}</p>
            <Link href={h("/create")} className="btn mt-8 bg-white px-7 py-3.5 text-base text-ink hover:bg-brand-soft">{t.finalCta.cta}</Link>
          </div>
          <div role="img" aria-label={t.finalCta.screenshotAlt} className="rounded-2xl bg-white p-3 text-ink shadow-2xl">
            <div className="grid grid-cols-[7rem_1fr] gap-3 text-[11px]">
              <div className="space-y-1.5 rounded-xl bg-page p-2">
                {[t.dash.nav.dialogs, t.dash.nav.leads, t.dash.nav.settings, t.dash.nav.knowledge, t.dash.nav.test, t.dash.nav.analytics].map((n, i) => (
                  <div key={n} className={`truncate rounded-md px-2 py-1 ${i === 0 ? "bg-brand text-white" : "text-muted"}`}>{n}</div>
                ))}
              </div>
              <div className="space-y-2">
                {["Aigerim · +7 701…", "Daniyar", "Олег · запись 17:30"].map((n, i) => (
                  <div key={n} className="flex items-center justify-between rounded-lg border border-line px-2 py-1.5">
                    <span className="truncate">{n}</span>
                    {i === 0 && <span className="rounded-full bg-brand-soft px-1.5 text-[9px] font-medium text-brand">lead</span>}
                  </div>
                ))}
                <div className="rounded-lg bg-page p-2 text-muted">{t.hero.chatPreviewBot}</div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
