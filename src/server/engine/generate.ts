import { detectNiche, type Niche } from "@/content/niches";
import type { Locale } from "@/i18n/config";
import { env } from "../env";
import { getProvider } from "../llm";

export interface GeneratedBot {
  name: string;
  niche: string | null;
  prompt: string;
  priceItems: { name: string; price: string }[];
  faq: { question: string; answer: string }[];
  workingHours: Record<string, [string, string][]>;
}

export const DEFAULT_HOURS: Record<string, [string, string][]> = {
  mon: [["09:00", "19:00"]],
  tue: [["09:00", "19:00"]],
  wed: [["09:00", "19:00"]],
  thu: [["09:00", "19:00"]],
  fri: [["09:00", "19:00"]],
  sat: [["10:00", "16:00"]],
  sun: [],
};

const TEMPLATE: Record<Locale, (biz: string, niche?: Niche) => string> = {
  en: (biz, niche) => `You are the online sales assistant of “${biz}”${niche ? ` (${niche.name.en.toLowerCase()})` : ""}.

Goal: answer customers quickly and politely, help them choose a service, and book them or collect a request (name + phone).

How to talk:
- Be warm, short and clear: 1–4 sentences per message, no long lists unless asked.
- Ask one clarifying question at a time.
- Always try to move the conversation to the next step: a booking, a visit or a phone number.

What you know:
- Use only the business facts, price list, FAQ and knowledge base given to you.
- If the price or detail is missing, say you will clarify it with a manager. Never invent prices, discounts or promises.

At night and on weekends:
- Answer as usual, collect the request and say a manager will confirm in working hours.

Hand off to a human when the customer asks for one, complains, or the question is complex or sensitive.`,
  ru: (biz, niche) => `Ты — онлайн-ассистент по продажам компании «${biz}»${niche ? ` (${niche.name.ru.toLowerCase()})` : ""}.

Цель: быстро и вежливо отвечать клиентам, помогать выбрать услугу, записывать или собирать заявку (имя + телефон).

Как общаться:
- Тепло, коротко и понятно: 1–4 предложения в сообщении, без длинных списков, если не просят.
- Задавай по одному уточняющему вопросу.
- Всегда веди диалог к следующему шагу: запись, визит или номер телефона.

Что ты знаешь:
- Используй только данные о бизнесе, прайс-лист, FAQ и базу знаний, которые тебе даны.
- Если цены или детали нет — скажи, что уточнишь у менеджера. Никогда не придумывай цены, скидки и обещания.

Ночью и в выходные:
- Отвечай как обычно, собирай заявку и говори, что менеджер подтвердит в рабочее время.

Передавай диалог человеку, если клиент просит менеджера, жалуется или вопрос сложный или деликатный.`,
  kk: (biz, niche) => `Сен — «${biz}» компаниясының онлайн сату көмекшісісің${niche ? ` (${niche.name.kk.toLowerCase()})` : ""}.

Мақсат: клиенттерге жылдам әрі сыпайы жауап беру, қызмет таңдауға көмектесу, жазып қою немесе өтінім жинау (аты + телефоны).

Қалай сөйлесу керек:
- Жылы, қысқа әрі түсінікті: бір хабарламада 1–4 сөйлем, сұрамаса ұзақ тізімсіз.
- Бір уақытта бір нақтылау сұрағын қой.
- Әңгімені әрқашан келесі қадамға бағытта: жазылу, келу немесе телефон нөмірі.

Не білесің:
- Тек саған берілген бизнес деректерін, прайс-парақты, FAQ-ты және білім қорын қолдан.
- Баға немесе мәлімет жоқ болса — менеджерден нақтылайтыныңды айт. Ешқашан баға, жеңілдік немесе уәде ойдан шығарма.

Түнде және демалыс күндері:
- Әдеттегідей жауап бер, өтінім жина және менеджер жұмыс уақытында растайтынын айт.

Клиент менеджерді сұраса, шағымданса немесе сұрақ күрделі не нәзік болса, диалогты адамға бер.`,
};

function nameFromDescription(description: string): string {
  const quoted = description.match(/[«"“']([^»"”']{2,60})[»"”']/);
  if (quoted) return quoted[1].trim();
  const first = description.split(/[,.;\n]/)[0].trim();
  return first.length > 60 ? first.slice(0, 57) + "…" : first || "My business";
}

/** Template-based generation (no LLM). Prices are left empty for the owner to fill in. */
export function generateFromTemplate(description: string, locale: Locale): GeneratedBot {
  const niche = detectNiche(description);
  const name = nameFromDescription(description);
  const services = niche?.services?.[locale] ?? [];
  return {
    name,
    niche: niche?.slug ?? null,
    prompt: TEMPLATE[locale](name, niche) + `\n\n${locale === "ru" ? "Описание бизнеса" : locale === "kk" ? "Бизнес сипаттамасы" : "Business description"}: ${description}`,
    priceItems: services.map((s) => ({ name: s, price: "" })),
    faq: [],
    workingHours: DEFAULT_HOURS,
  };
}

/** Generate a bot from a one-line business description: LLM when available, template otherwise. */
export async function generateBot(description: string, locale: Locale): Promise<GeneratedBot> {
  const base = generateFromTemplate(description, locale);
  const provider = getProvider();
  if (provider.name === "mock") return base;
  try {
    const lang = locale === "ru" ? "Russian" : locale === "kk" ? "Kazakh" : "English";
    const r = await provider.chat({
      model: env.defaultModel,
      maxTokens: 1500,
      messages: [
        {
          role: "system",
          content: `You help small businesses set up an AI sales assistant. From a one-line description, return strict JSON:
{"name": string (business name, short), "services": string[] (5-8 typical services this business likely offers, names only), "faq": [{"question": string, "answer": string}] (0-3 generic, safe FAQ items that do not state prices, addresses or facts you don't know), "extra_instructions": string (3-6 short bullet lines specific to this niche: what to clarify before booking, typical customer worries)}
Write all text in ${lang}. Never invent prices, addresses, phone numbers or guarantees.`,
        },
        { role: "user", content: description },
      ],
    });
    const json = JSON.parse(r.content.replace(/^```(?:json)?|```$/g, "").trim());
    return {
      ...base,
      name: typeof json.name === "string" && json.name ? json.name.slice(0, 80) : base.name,
      prompt: TEMPLATE[locale](json.name || base.name, detectNiche(description)) +
        (json.extra_instructions ? `\n\n${String(json.extra_instructions)}` : "") +
        `\n\n${locale === "ru" ? "Описание бизнеса" : locale === "kk" ? "Бизнес сипаттамасы" : "Business description"}: ${description}`,
      priceItems: Array.isArray(json.services) && json.services.length ? json.services.slice(0, 12).map((s: unknown) => ({ name: String(s).slice(0, 120), price: "" })) : base.priceItems,
      faq: Array.isArray(json.faq) ? json.faq.slice(0, 5).filter((f: { question?: string; answer?: string }) => f?.question && f?.answer).map((f: { question: string; answer: string }) => ({ question: String(f.question), answer: String(f.answer) })) : [],
    };
  } catch {
    return base;
  }
}
