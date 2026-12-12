// The team's public contacts (shown on the landing page and in the footer). Each can be overridden per deployment.
const phone = process.env.NEXT_PUBLIC_SUPPORT_PHONE || "+7 702 991 1959";
const phoneDigits = phone.replace(/\D/g, "");

export const SITE = {
  company: process.env.NEXT_PUBLIC_COMPANY_NAME || "SlotFlow",
  companyDetails: process.env.NEXT_PUBLIC_COMPANY_DETAILS || "",
  telegram: process.env.NEXT_PUBLIC_SUPPORT_TELEGRAM || "https://t.me/poipoirut",
  whatsapp: process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || `https://wa.me/${phoneDigits}`,
  instagram: process.env.NEXT_PUBLIC_SUPPORT_INSTAGRAM || "https://instagram.com/aruxqau",
  phone,
  phoneHref: `tel:+${phoneDigits}`,
  email: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "",
  github: process.env.NEXT_PUBLIC_GITHUB_URL || "",
  url: (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, ""),
};
