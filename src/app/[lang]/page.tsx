import Link from "next/link";
import { Attribution } from "@/components/landing/Attribution";
import { ContactCard } from "@/components/landing/ContactCard";
import { FaqItem } from "@/components/landing/FaqItem";
import { DemoWidget } from "@/components/landing/DemoWidget";
import { IntegrationsGrid } from "@/components/landing/IntegrationsGrid";
import { NightCounter, PlatformStats } from "@/components/landing/NightCounter";
import { PricingTiers } from "@/components/landing/PricingTiers";
import { ThreeSteps } from "@/components/landing/ThreeSteps";
import { FEATURED_NICHES } from "@/content/niches";
import { isLocale, type Locale } from "@/i18n/config";
import { fmt, getDict } from "@/i18n";
import { SITE } from "@/lib/site";

function Tick() {
  return (
    <svg className="mt-0.5 shrink-0 text-brand" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
  );
}

function Heading({ id, title, subtitle }: { id: string; title: string; subtitle?: string }) {
  return (
    <div className="max-w-2xl">
      <h2 id={`${id}-title`} className="h2">{title}</h2>
      {subtitle && <p className="mt-4 text-lg leading-relaxed text-muted">{subtitle}</p>}
    </div>
  );
}

function Section({ id, title, subtitle, children, className = "" }: { id: string; title: string; subtitle?: string; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={`container-x scroll-mt-20 py-20 sm:py-28 ${className}`} aria-labelledby={`${id}-title`}>
      <Heading id={id} title={title} subtitle={subtitle} />
      <div className="mt-12">{children}</div>
    </section>
  );
}

/** One day, hour by hour. The dark hours are the ones the product exists for. */
function DayStrip({ t }: { t: { label: string; night: string; day: string } }) {
  return (
    <figure aria-label={t.label}>
      <div className="grid h-14 grid-cols-[repeat(24,minmax(0,1fr))] gap-px sm:h-20 sm:gap-1" aria-hidden>
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} className={`sf-hour rounded-sm sm:rounded-md ${h >= 20 || h < 9 ? "bg-night" : "bg-line"}`} style={{ "--d": `${h * 0.03}s` } as React.CSSProperties} />
        ))}
      </div>
      <div className="relative mt-2 h-5 text-xs tabular-nums text-muted" aria-hidden>
        <span className="absolute left-0">00:00</span>
        <span className="absolute left-[37.5%] -translate-x-1/2">09:00</span>
        <span className="absolute left-[83.33%] -translate-x-1/2">20:00</span>
        <span className="absolute right-0 hidden sm:block">24:00</span>
      </div>
      <figcaption className="mt-4 flex flex-col gap-2 text-sm sm:flex-row sm:gap-10">
        <span className="flex gap-2 font-medium"><span className="mt-1 h-3 w-3 shrink-0 rounded-sm bg-night" aria-hidden />{t.night}</span>
        <span className="flex gap-2 text-muted"><span className="mt-1 h-3 w-3 shrink-0 rounded-sm bg-line" aria-hidden />{t.day}</span>
      </figcaption>
    </figure>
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

      {/* 1. Hero */}
      <section className="container-x grid items-center gap-12 pb-16 pt-10 sm:pt-16 lg:grid-cols-[7fr_5fr] lg:gap-16">
        <div>
          <h1 className="font-display text-[2.5rem] font-bold leading-[1.05] tracking-[-0.035em] sm:text-[3.25rem]">
            <span className="sf-soft-in block text-balance [--d:0s]">{t.hero.title}</span>{" "}
            <span className="sf-soft-in block text-balance text-brand [--d:0.15s]">{t.hero.titleAccent}</span>
          </h1>
          <p className="sf-soft-in mt-6 max-w-md text-lg leading-relaxed text-muted [--d:0.3s]">{t.hero.subtitle}</p>
          <div className="sf-soft-in mt-9 flex flex-wrap gap-3 [--d:0.4s]">
            <Link href={h("/create")} className="btn-primary px-7 py-3.5 text-base">{t.hero.ctaCreate}</Link>
            <a href="#demo" className="btn-secondary px-7 py-3.5 text-base">{t.hero.ctaDemo}</a>
          </div>
        </div>
        <div className="sf-soft-in [--d:0.25s]" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/niches/dentistry.jpg" alt="" width={614} height={454} fetchPriority="high" className="aspect-[4/3] w-full rounded-2xl object-cover" />
          <div className="relative -mt-14 ml-3 mr-3 space-y-2 rounded-2xl border border-line bg-white p-4 shadow-[0_24px_40px_-24px_rgba(9,45,38,0.35)] sm:ml-8 sm:mr-[-1rem]">
            <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-sm text-white">{t.hero.chatPreviewCustomer}</p>
            <p className="max-w-[92%] rounded-2xl rounded-bl-md bg-page px-4 py-2.5 text-sm animate-fade-up [animation-delay:1s]">{t.hero.chatPreviewBot}</p>
            <p className="text-right text-xs tabular-nums text-muted">{t.hero.chatPreviewTime}</p>
          </div>
        </div>
      </section>

      {/* 2. The hours, and the live count of night answers */}
      <div className="border-y border-line bg-white">
        <div className="container-x space-y-8 py-12">
          <DayStrip t={t.hero.hours} />
          <NightCounter t={t} locale={locale} />
        </div>
      </div>

      {/* 3. Interactive demo */}
      <section id="demo" className="container-x grid scroll-mt-20 items-start gap-10 py-20 sm:py-28 lg:grid-cols-[2fr_3fr] lg:gap-16" aria-labelledby="demo-title">
        <div className="lg:sticky lg:top-28">
          <Heading id="demo" title={t.demo.title} subtitle={t.demo.subtitle} />
        </div>
        <DemoWidget locale={locale} t={t} />
      </section>

      {/* 4. Platform numbers (real data, no testimonials) */}
      <section className="container-x pb-20 sm:pb-28" aria-labelledby="numbers-title">
        <div className="border-t border-ink pt-8">
          <Heading id="numbers" title={t.proof.title} subtitle={t.proof.subtitle} />
          <div className="mt-8">
            <PlatformStats t={t} locale={locale} />
          </div>
        </div>
      </section>

      {/* 6. ChatGPT / Claude */}
      <div className="border-y border-line bg-white">
        <Section id="chatgpt" title={t.chatgpt.title} subtitle={t.chatgpt.subtitle}>
          <div className="grid gap-12 lg:grid-cols-[6fr_5fr]">
            <div className="space-y-3 rounded-2xl bg-page p-5 sm:p-8" aria-hidden>
              <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-night px-4 py-2.5 text-sm text-white">{t.chatgpt.mockUser}</p>
              <p className="max-w-[85%] rounded-2xl rounded-bl-md bg-white px-4 py-2.5 text-sm">{t.chatgpt.mockAssistant}</p>
              <div className="pt-4">
                <p className="mb-2 text-sm font-medium">{t.chatgpt.resultTitle}</p>
                <ul className="space-y-1.5 text-sm">
                  {t.chatgpt.checklist.map((c) => (
                    <li key={c} className="flex gap-2"><Tick />{c}</li>
                  ))}
                </ul>
              </div>
              <p className="pt-4 text-sm text-muted">{t.chatgpt.chips.join(", ")}</p>
            </div>
            <div>
              <h3 className="mb-4 font-medium">{t.chatgpt.commandsTitle}</h3>
              <ul className="mb-8 space-y-2 font-display text-xl leading-snug">
                {t.chatgpt.commands.map((c) => (
                  <li key={c}>«{c}»</li>
                ))}
              </ul>
              <ul className="mb-8 space-y-2 text-sm text-muted">
                {t.chatgpt.bullets.map((b) => (
                  <li key={b} className="flex gap-2"><Tick />{b}</li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-3">
                <Link href={h("/docs#mcp")} className="btn-primary">{t.chatgpt.connect}</Link>
                <Link href={h("/docs/guide#chatgpt")} className="btn-secondary">{t.chatgpt.video}</Link>
              </div>
            </div>
          </div>
        </Section>
      </div>

      {/* 7. Works for three */}
      <Section id="features" title={t.three.title}>
        <ThreeSteps steps={t.three.cards} messages={t.three.timeline} items={t.three.ownerItems} labels={{ phoneName: t.three.phoneName, typing: t.three.typing, pause: t.three.pause, resume: t.three.resume, panelTitle: t.three.ownerTitle, dayGap: t.three.dayGap, reminder: t.three.reminder, placeholder: t.three.placeholder }} />
      </Section>

      {/* 8. Niches */}
      <Section id="niches" title={t.nichesSection.title} subtitle={t.nichesSection.subtitle} className="pt-0 sm:pt-0">
        <ul className="grid gap-x-5 gap-y-12 sm:grid-cols-6">
          {FEATURED_NICHES.map((n, i) => (
            <li key={n.slug} className={i < 2 ? "sm:col-span-3" : "sm:col-span-2"}>
              <Link href={h(`/for/${n.slug}`)} className="group block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand">
                <span className={`block overflow-hidden rounded-2xl bg-line ${i < 2 ? "aspect-[16/10]" : "aspect-[4/3]"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/niches/${n.slug}.jpg`} alt="" loading="lazy" width={614} height={454} className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]" />
                </span>
                <h3 className={`mt-4 font-display font-semibold leading-snug group-hover:text-brand ${i < 2 ? "text-2xl" : "text-lg"}`}>{n.name[locale]}</h3>
                <p className="mt-1 line-clamp-2 max-w-md text-sm leading-relaxed text-muted">{n.tagline?.[locale]}</p>
              </Link>
            </li>
          ))}
        </ul>
        <Link href={h("/for")} className="btn-secondary mt-10">{t.common.allNiches}</Link>
      </Section>

      {/* 9. Integrations */}
      <div className="border-t border-line">
        <Section id="integrations" title={t.integrations.title} subtitle={t.integrations.subtitle}>
          <IntegrationsGrid items={t.integrations.items} availableLabel={t.integrations.available} soonLabel={t.integrations.soon} />
        </Section>
      </div>

      {/* 10. Free for everyone */}
      <div className="border-t border-line bg-white">
        <section id="free" className="container-x grid scroll-mt-20 gap-12 py-20 sm:py-28 lg:grid-cols-2" aria-labelledby="free-title">
          <div>
            <p className="font-display text-7xl font-bold tracking-[-0.04em] text-brand sm:text-8xl">0 ₸</p>
            <div className="mt-6">
              <Heading id="free" title={t.free.title} subtitle={t.free.subtitle} />
            </div>
          </div>
          <div>
            <h3 className="mb-4 font-medium">{t.free.includedTitle}</h3>
            <ul className="space-y-3">
              {t.free.included.map((i) => (
                <li key={i} className="flex gap-3"><Tick />{i}</li>
              ))}
            </ul>
            <h3 className="mt-10 font-medium">{t.free.fairTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{fmt(t.free.fairText, { quota })}</p>
          </div>
        </section>
      </div>

      {/* 10b. Plans: fake-door pricing with intent tracking (#38) */}
      <Section id="plans" title={t.pricing.title} subtitle={t.pricing.subtitle}>
        <PricingTiers t={t.pricing} createHref={h("/create")} />
      </Section>

      {/* 11. FAQ */}
      <section id="faq" className="container-x grid scroll-mt-20 items-start gap-10 pb-20 sm:pb-28 lg:grid-cols-[1fr_2fr] lg:gap-16" aria-labelledby="faq-title">
        <div className="lg:sticky lg:top-28">
          <Heading id="faq" title={t.faq.title} />
        </div>
        <div className="divide-y divide-line border-y border-line">
          {t.faq.items.map((f) => (
            <FaqItem key={f.q} icon={f.icon} question={f.q} answer={f.a} />
          ))}
        </div>
      </section>

      <ContactCard t={t} />

      {/* 12. Final CTA */}
      <section className="container-x pt-10" aria-labelledby="final-title">
        <div className="grid overflow-hidden rounded-2xl bg-night text-white lg:grid-cols-2">
          <div className="p-8 sm:p-14">
            <h2 id="final-title" className="h2">{t.finalCta.title}</h2>
            <p className="mt-4 max-w-sm text-lg text-white/75">{t.finalCta.subtitle}</p>
            <Link href={h("/create")} className="btn mt-8 bg-white px-7 py-3.5 text-base text-night hover:bg-brand-soft">{t.finalCta.cta}</Link>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/niches/restaurants.jpg" alt="" loading="lazy" width={614} height={454} className="h-56 w-full object-cover lg:h-full" />
        </div>
      </section>
    </>
  );
}
