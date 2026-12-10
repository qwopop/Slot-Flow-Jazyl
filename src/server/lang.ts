export type ReplyLanguage = "en" | "kk" | "ru";

const KK_LETTERS = /[әғқңөұүһіӘҒҚҢӨҰҮҺІ]/;
const KK_WORDS = /(^|[^а-яёәғқңөұүһі])(сәлем|салем|қанша|канша|бағасы|рахмет|қайырлы|жазылу|жазылғым|керек|бар ма|иә|жоқ|қалай|қашан|қайда|мен|сіз|сізде|бізде|ма\?|ме\?|ба\?|бе\?|па\?|пе\?)(?=$|[^а-яёәғқңөұүһі])/i;

/** Detect the customer's language among Kazakh, Russian and English. */
export function detectLanguage(text: string, fallback: ReplyLanguage = "en"): ReplyLanguage {
  const t = (text || "").trim();
  if (!t) return fallback;
  if (KK_LETTERS.test(t)) return "kk";
  const cyr = (t.match(/[а-яё]/gi) || []).length;
  const lat = (t.match(/[a-z]/gi) || []).length;
  if (cyr === 0 && lat === 0) return fallback;
  if (cyr >= lat) {
    if (KK_WORDS.test(t.toLowerCase())) return "kk";
    return "ru";
  }
  return "en";
}

export const LANGUAGE_NAMES: Record<ReplyLanguage, string> = {
  en: "English",
  kk: "Kazakh",
  ru: "Russian",
};
