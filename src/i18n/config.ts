export const locales = ["en", "kk", "ru"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";
export const LOCALE_COOKIE = "sf_lang";

export function isLocale(v: string | undefined | null): v is Locale {
  return !!v && (locales as readonly string[]).includes(v);
}

export const localeNames: Record<Locale, string> = { en: "English", kk: "Қазақша", ru: "Русский" };
export const localeShort: Record<Locale, string> = { en: "EN", kk: "KK", ru: "RU" };
/** BCP-47 tags for hreflang / Intl */
export const localeTags: Record<Locale, string> = { en: "en", kk: "kk-KZ", ru: "ru-RU" };

/** Pick a supported locale from an Accept-Language header (fallback English). */
export function negotiateLocale(acceptLanguage: string | null | undefined): Locale {
  if (!acceptLanguage) return defaultLocale;
  const prefs = acceptLanguage
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { tag: tag.toLowerCase(), q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const { tag } of prefs) {
    const base = tag.split("-")[0];
    if (base === "kk" || base === "kz") return "kk";
    if (base === "ru") return "ru";
    if (base === "en") return "en";
  }
  return defaultLocale;
}

/** A value that must exist in all three languages (missing language = type error = failed build). */
export type L10n<T = string> = Record<Locale, T>;
