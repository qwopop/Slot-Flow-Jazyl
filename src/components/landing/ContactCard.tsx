import type { Dict } from "@/i18n";
import { SITE } from "@/lib/site";

const ICON = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

function WhatsAppIcon() {
  return (
    <svg {...ICON}>
      <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
      <path d="M16 13.5c-.5 1-1.6 1.5-2.7 1.2-2.4-.7-4.5-2.8-5.2-5.2-.3-1.1.2-2.2 1.2-2.7l.7-.3 1 2-.6.6c.4 1 1.3 1.9 2.3 2.3l.6-.6 2 1z" />
    </svg>
  );
}

function TelegramIcon() {
  return (
    <svg {...ICON}>
      <path d="M21.5 3.5 2.8 10.7c-.9.4-.9 1.1-.2 1.3l4.8 1.5 1.8 5.6c.2.6.4.8.9.8.4 0 .6-.2.9-.5l2.3-2.2 4.7 3.5c.9.5 1.5.2 1.7-.8L22.6 4.9c.3-1.3-.5-1.9-1.1-1.4Z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg {...ICON}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" />
    </svg>
  );
}

/** Where visitors can reach the team directly. Links open in a new tab; the brand names are not translated. */
export function ContactCard({ t }: { t: Dict }) {
  const link = { target: "_blank", rel: "noopener noreferrer" } as const;
  return (
    <section id="contact" className="container-x scroll-mt-20 pb-6" aria-labelledby="contact-title">
      <div className="mx-auto max-w-md rounded-[var(--radius-card)] border border-line bg-white p-6 shadow-sm">
        <h2 id="contact-title" className="text-xl font-semibold tracking-[-0.02em]">{t.contact.title}</h2>
        <p className="mt-2 text-muted">{t.contact.text}</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <a href={SITE.whatsapp} {...link} className="btn flex items-center justify-center gap-2 bg-[#25d366] px-5 py-3 font-semibold text-ink hover:brightness-95">
            <WhatsAppIcon />WhatsApp
          </a>
          <a href={SITE.telegram} {...link} className="btn flex items-center justify-center gap-2 border border-line bg-white px-5 py-3 font-semibold text-ink hover:bg-page">
            <TelegramIcon />Telegram
          </a>
        </div>
        <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <a href={SITE.instagram} {...link} className="inline-flex items-center gap-1.5 font-semibold text-ink underline underline-offset-4 hover:text-brand">
            <InstagramIcon />Instagram
          </a>
          <span className="text-muted">
            {t.contact.phone} <a href={SITE.phoneHref} className="font-medium text-ink hover:text-brand">{SITE.phone}</a>
          </span>
        </p>
      </div>
    </section>
  );
}
