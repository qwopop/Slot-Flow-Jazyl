"use client";

import { usePathname } from "next/navigation";
import { locales, localeNames, localeShort, LOCALE_COOKIE, type Locale } from "@/i18n/config";

/** Switches /xx/... to the same page in another language and remembers the choice. */
export function LanguageSwitcher({ locale, label }: { locale: Locale; label: string }) {
  const pathname = usePathname() || `/${locale}`;
  const rest = pathname.replace(/^\/(en|kk|ru)(?=\/|$)/, "");
  return (
    <nav aria-label={label} className="flex items-center gap-1 rounded-full border border-line bg-white p-0.5 text-xs font-semibold">
      {locales.map((l) => (
        <a
          key={l}
          href={`/${l}${rest}`}
          hrefLang={l}
          lang={l}
          aria-current={l === locale ? "true" : undefined}
          title={localeNames[l]}
          onClick={() => {
            document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
          }}
          className={`rounded-full px-2.5 py-1 transition ${l === locale ? "bg-brand text-white" : "text-muted hover:text-ink"}`}
        >
          {localeShort[l]}
        </a>
      ))}
    </nav>
  );
}
