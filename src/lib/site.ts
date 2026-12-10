import type { Locale } from "@/i18n/config";

export const SITE = {
  company: process.env.NEXT_PUBLIC_COMPANY_NAME || "SlotFlow",
  companyDetails: process.env.NEXT_PUBLIC_COMPANY_DETAILS || "",
  telegram: process.env.NEXT_PUBLIC_SUPPORT_TELEGRAM || "",
  email: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "",
  github: process.env.NEXT_PUBLIC_GITHUB_URL || "",
  url: (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, ""),
};

export function href(locale: Locale, path = "") {
  return `/${locale}${path}`;
}
