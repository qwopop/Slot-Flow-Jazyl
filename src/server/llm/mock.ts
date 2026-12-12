/**
 * Offline, deterministic "mock" LLM provider.
 *
 * Used when no OpenAI key is configured (local development, CI, tests). It is NOT a language model:
 * it reads the structured sections that the context builder puts into the system prompt
 * (PRICE LIST, FAQ, KNOWLEDGE, Reply language, MODE) and applies simple rules, including
 * tool calls (save_lead, handoff_to_human, get_free_slots, create_booking, note_missing_info).
 * This lets the whole pipeline run end-to-end without network access.
 */
import { createHash } from "node:crypto";
import type { ChatMessage, ChatRequest, ChatResult, LLMProvider, ToolCall } from "./types";
import { EMBEDDING_DIM } from "./types";
import { jittered, llmLatencyMs, loadTestMode } from "../load-test";

type L = "en" | "kk" | "ru";

const T = {
  greet: {
    en: "Hello! I'm the assistant of {biz}. How can I help you?",
    ru: "Здравствуйте! Я ассистент {biz}. Чем могу помочь?",
    kk: "Сәлеметсіз бе! Мен {biz} көмекшісімін. Қалай көмектесе аламын?",
  },
  price: {
    en: "{item} costs {price}.",
    ru: "{item} стоит {price}.",
    kk: "{item} бағасы — {price}.",
  },
  priceTail: {
    en: " Would you like to book? Leave your name and phone number and we will confirm.",
    ru: " Хотите записаться? Оставьте имя и номер телефона, и мы подтвердим запись.",
    kk: " Жазылғыңыз келе ме? Атыңыз бен телефон нөміріңізді қалдырыңыз, біз растаймыз.",
  },
  unknown: {
    en: "Good question! I don't have exact information on that yet — I'll clarify with a manager and get back to you.",
    ru: "Хороший вопрос! Точной информации у меня пока нет — я уточню у менеджера и вернусь к вам с ответом.",
    kk: "Жақсы сұрақ! Бұл туралы нақты ақпаратым әзірге жоқ — менеджерден нақтылап, сізге хабарласамын.",
  },
  leadSaved: {
    en: "Thank you{name}! I've passed your request to the team — they will contact you at {phone} shortly.",
    ru: "Спасибо{name}! Я передал вашу заявку команде — с вами свяжутся по номеру {phone} в ближайшее время.",
    kk: "Рахмет{name}! Өтінішіңізді командаға жібердім — жақын арада {phone} нөмірі бойынша хабарласады.",
  },
  handoff: {
    en: "I'm passing your conversation to a manager — a person will reply here soon.",
    ru: "Передаю ваш вопрос менеджеру — скоро вам ответит живой человек.",
    kk: "Сұрағыңызды менеджерге беремін — жақында сізге адам жауап береді.",
  },
  slots: {
    en: "Here are the nearest free times: {slots}. Which one suits you?",
    ru: "Ближайшее свободное время: {slots}. Какое вам удобно?",
    kk: "Ең жақын бос уақыттар: {slots}. Қайсысы ыңғайлы?",
  },
  noSlots: {
    en: "Unfortunately there are no free slots in the next days. I'll ask a manager to contact you.",
    ru: "К сожалению, в ближайшие дни свободного времени нет. Я попрошу менеджера связаться с вами.",
    kk: "Өкінішке қарай, жақын күндері бос уақыт жоқ. Менеджерден сізбен хабарласуын сұраймын.",
  },
  booked: {
    en: "Done! You are booked for {time}. See you!",
    ru: "Готово! Вы записаны на {time}. Ждём вас!",
    kk: "Дайын! Сіз {time} уақытына жазылдыңыз. Күтеміз!",
  },
  followup: {
    en: "Hello again! You asked about {topic} — do you still have any questions? I'd be happy to help you book a convenient time.",
    ru: "Здравствуйте ещё раз! Вы спрашивали про {topic} — остались ли вопросы? С радостью помогу подобрать удобное время.",
    kk: "Тағы сәлем! Сіз {topic} туралы сұрадыңыз — сұрақтарыңыз қалды ма? Ыңғайлы уақытты таңдауға қуана көмектесемін.",
  },
  demoAsk: {
    en: "Hi! Describe your business in one line (for example: “dental clinic in Almaty”), and I'll show you how your bot would talk to customers.",
    ru: "Привет! Опишите ваш бизнес одной строкой (например: «стоматология в Алматы»), и я покажу, как ваш бот будет общаться с клиентами.",
    kk: "Сәлем! Бизнесіңізді бір жолмен сипаттаңыз (мысалы: «Алматыдағы стоматология»), мен сіздің ботыңыз клиенттермен қалай сөйлесетінін көрсетемін.",
  },
  demoIntro: {
    en: "Great! Now I'm the bot of “{biz}”. Write to me as a customer would — ask about prices, booking or working hours.",
    ru: "Отлично! Теперь я — бот «{biz}». Напишите мне как клиент: спросите о ценах, записи или графике работы.",
    kk: "Тамаша! Енді мен — «{biz}» боты. Маған клиент сияқты жазыңыз: бағалар, жазылу немесе жұмыс уақыты туралы сұраңыз.",
  },
  demoPrice: {
    en: "In this demo I don't know your real prices, so I would honestly say: “Let me check the exact price with a manager — may I have your name and phone number?” In your real bot, prices come from your price list.",
    ru: "В демо я не знаю ваших реальных цен, поэтому честно отвечу: «Уточню точную стоимость у менеджера — подскажите ваше имя и номер телефона?» В настоящем боте цены берутся из вашего прайс-листа.",
    kk: "Демода мен сіздің нақты бағаларыңызды білмеймін, сондықтан шынын айтамын: «Нақты бағасын менеджерден нақтылаймын — атыңыз бен телефоныңызды айтасыз ба?» Нағыз ботта бағалар сіздің прайс-парағыңыздан алынады.",
  },
  demoGeneric: {
    en: "Of course! I can tell you about services, help choose a time and book you. What exactly are you interested in?",
    ru: "Конечно! Я расскажу об услугах, помогу выбрать время и запишу вас. Что именно вас интересует?",
    kk: "Әрине! Қызметтер туралы айтып, уақыт таңдауға көмектесіп, сізді жазып қоямын. Сізді нақты не қызықтырады?",
  },
  knowledge: {
    en: "{fact}",
    ru: "{fact}",
    kk: "{fact}",
  },
};

function fill(s: string, vars: Record<string, string>) {
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}

function section(system: string, name: string): string {
  const re = new RegExp(`^# ${name}\\n([\\s\\S]*?)(?=^# |$(?![\\s\\S]))`, "m");
  const m = system.match(re);
  return m ? m[1].trim() : "";
}

const STOP = new Set(
  "the a an is are of for to and or in on at how much what does do you your i me my price cost costs сколько стоит цена какая какой как у вас есть это что на в и или для по мне қанша бағасы бар ма сізде мен сіз бұл не үшін қандай".split(" "),
);

function tokenize(s: string): string[] {
  return (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w.length > 1 && !STOP.has(w));
}

function stem(w: string) {
  return w.length > 5 ? w.slice(0, w.length - 2) : w.length > 3 ? w.slice(0, w.length - 1) : w;
}

function overlap(a: string, b: string): number {
  const A = new Set(tokenize(a).map(stem));
  const B = new Set(tokenize(b).map(stem));
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n;
}

const PHONE_RE = /(\+?\d[\d\s\-()]{8,}\d)/;
const HUMAN_RE = /(human|manager|operator|real person|complain|complaint|менеджер|оператор|живой|человек|жалоб|адаммен|менеджерге|шағым)/i;
const BOOK_RE = /(book|appointment|reserve|schedule|запис|забронир|жазыл|брондау)/i;
const PRICE_RE = /(price|cost|how much|сколько|стоит|цена|стоимость|қанша|бағасы|баға)/i;
const SLOT_PICK_RE = /(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2})/;

function lastUserText(messages: ChatMessage[]): string {
  const out: string[] = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "user") out.unshift(m.content);
    else if (m.role === "assistant") break;
  }
  return out.join("\n");
}

function extractName(text: string): string | undefined {
  const m =
    text.match(/(?:[Mm]y name is|I am|I'm)\s+([A-Z][a-z]+)/) ||
    text.match(/(?:[Мм]еня зовут|(?:^|\s)[Яя])\s+([А-ЯЁ][а-яё]+)/) ||
    text.match(/(?:[Аа]тым|[Ее]сімім)\s+([А-ЯЁӘҒҚҢӨҰҮҺІ][а-яёәғқңөұүһі]+)/);
  if (m) return m[1];
  // A bare "Name Surname +7 700 123 45 67": whatever is left after removing the phone is the name.
  const rest = text.replace(PHONE_RE, " ").replace(/[\d+()\-:,;.!?]/g, " ").replace(/\s+/g, " ").trim();
  const NOT_NAME = /^(hi|hello|hey|phone|number|call|please|привет|здравствуйте|здравствуй|добрый|номер|телефон|звоните|пожалуйста|сәлем|сәлеметсіз|нөмір|телефон)(?![\p{L}])/iu;
  if (/^[\p{L}'’-]{2,}(?: [\p{L}'’-]{2,}){0,3}$/u.test(rest) && rest.length <= 60 && !NOT_NAME.test(rest)) {
    return rest.split(" ").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  }
  return undefined;
}

let callCounter = 0;
function tc(name: string, args: Record<string, unknown>): ToolCall {
  return { id: `mock_${++callCounter}`, name, arguments: args };
}

function approxTokens(messages: ChatMessage[]) {
  return Math.ceil(messages.reduce((n, m) => n + m.content.length, 0) / 4);
}

export function mockChat(req: ChatRequest): ChatResult {
  const system = req.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  const lang = ((system.match(/Reply language: (en|kk|ru)/) || [])[1] || "en") as L;
  const mode = (system.match(/^MODE: (\w+)/m) || [])[1] || "reply";
  const biz = (system.match(/^Business name: (.+)$/m) || [])[1]?.trim() || "our company";
  const toolNames = new Set((req.tools || []).map((t) => t.name));
  const last = req.messages[req.messages.length - 1];
  const userText = lastUserText(req.messages);
  const result = (content: string, toolCalls: ToolCall[] = []): ChatResult => ({
    content,
    toolCalls,
    usage: { tokensIn: approxTokens(req.messages), tokensOut: Math.ceil(content.length / 4) + toolCalls.length * 20 },
    model: req.model,
  });

  // Follow-up / re-engagement message
  if (mode === "followup") {
    const topicLine = (system.match(/^Last topic: (.+)$/m) || [])[1] || "";
    const topic = topicLine.slice(0, 60) || (lang === "ru" ? "наши услуги" : lang === "kk" ? "біздің қызметтер" : "our services");
    return result(fill(T.followup[lang], { topic }));
  }

  // Landing-page demo
  if (mode === "demo") {
    const demoBiz = (system.match(/^Demo business: (.+)$/m) || [])[1]?.trim();
    if (!demoBiz) return result(T.demoAsk[lang]);
    if (/^Demo just started$/m.test(system)) return result(fill(T.demoIntro[lang], { biz: demoBiz }));
    if (PRICE_RE.test(userText)) return result(T.demoPrice[lang]);
    return result(T.demoGeneric[lang]);
  }

  // After a tool ran: produce the final message
  if (last?.role === "tool") {
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(last.content);
    } catch {
      /* ignore */
    }
    switch (last.name) {
      case "save_lead": {
        const name = data.name ? `, ${data.name}` : "";
        return result(fill(T.leadSaved[lang], { name, phone: String(data.phone ?? "") }));
      }
      case "handoff_to_human":
        return result(T.handoff[lang]);
      case "note_missing_info":
        return result(T.unknown[lang]);
      case "get_free_slots": {
        const slots = (data.slots as { label: string; time_range?: string }[] | undefined) || [];
        if (!slots.length) return result(T.noSlots[lang]);
        return result(fill(T.slots[lang], { slots: slots.slice(0, 3).map((s) => s.label).join(", ") }));
      }
      case "create_booking":
        if (data.ok) return result(fill(T.booked[lang], { time: String(data.label ?? "") }));
        return result(T.noSlots[lang]);
      default:
        return result(typeof data.result === "string" ? data.result : T.demoGeneric[lang]);
    }
  }

  const priceSection = section(system, "PRICE LIST");
  const items = priceSection
    .split("\n")
    .filter((l) => l.startsWith("- "))
    .map((l) => {
      const [name, price] = l.slice(2).split(" — ");
      return { name: (name || "").trim(), price: (price || "").trim(), line: l };
    })
    .filter((it) => it.price && !it.price.startsWith("("));

  // 1) Explicit request for a human or a complaint
  const keywords = (system.match(/^Handoff keywords: (.+)$/m) || [])[1];
  const kwHit = keywords ? keywords.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean).some((k) => userText.toLowerCase().includes(k)) : false;
  if (toolNames.has("handoff_to_human") && (HUMAN_RE.test(userText) || kwHit)) {
    return result("", [tc("handoff_to_human", { reason: kwHit ? "keyword" : "customer asked for a human" })]);
  }

  // 2) The customer picked a concrete slot
  if (toolNames.has("create_booking")) {
    const pick = userText.match(SLOT_PICK_RE)?.[1];
    if (pick) return result("", [tc("create_booking", { starts_at_local: pick.replace(" ", "T"), customer_name: extractName(userText) ?? "" })]);
  }

  // 2) Phone number shared -> lead
  const phone = userText.replace(SLOT_PICK_RE, "").match(PHONE_RE)?.[1];
  if (phone && toolNames.has("save_lead")) {
    const history = req.messages.filter((m) => m.role === "user").map((m) => m.content);
    const request = history.slice(-4, -1).join(" / ").slice(0, 300) || userText.slice(0, 300);
    return result("", [tc("save_lead", { name: extractName(userText) ?? "", phone: phone.replace(/[\s\-()]/g, ""), request })]);
  }

  // 3) Booking: pick a concrete slot or list free slots
  if (BOOK_RE.test(userText) && toolNames.has("get_free_slots")) {
    return result("", [tc("get_free_slots", { days: 3 })]);
  }

  // 4) Price question answered from the price list
  if (items.length || PRICE_RE.test(userText)) {
    let best: (typeof items)[number] | null = null;
    let bestScore = 0;
    for (const it of items) {
      const s = overlap(userText, it.name);
      if (s > bestScore) {
        bestScore = s;
        best = it;
      }
    }
    if (best && bestScore > 0) return result(fill(T.price[lang], { item: best.name, price: best.price }) + T.priceTail[lang]);
  }

  // 5) FAQ
  const faq = section(system, "FAQ");
  if (faq) {
    const pairs = faq.split(/\n(?=Q: )/).map((p) => {
      const [q, a] = p.split(/\nA: /);
      return { q: q.replace(/^Q: /, ""), a: (a || "").trim() };
    });
    let best: { q: string; a: string } | null = null;
    let bestScore = 0;
    for (const p of pairs) {
      const s = overlap(userText, p.q);
      if (s > bestScore) {
        bestScore = s;
        best = p;
      }
    }
    if (best && bestScore >= 1 && best.a) return result(best.a);
  }

  // 6) Knowledge base
  const kb = section(system, "KNOWLEDGE");
  if (kb) {
    const sentences = kb
      .replace(/^\[\d+\]\s*/gm, "")
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 10);
    let best = "";
    let bestScore = 0;
    for (const s of sentences) {
      const sc = overlap(userText, s);
      if (sc > bestScore) {
        bestScore = sc;
        best = s;
      }
    }
    if (best && bestScore >= 1) return result(fill(T.knowledge[lang], { fact: best }));
  }

  // 7) Price asked but unknown, or any substantive question we cannot answer
  const isGreeting = /^(hi|hello|hey|привет|здравствуйте|добрый|сәлем|салем|сәлеметсіз)/i.test(userText.trim());
  if (!isGreeting && userText.trim().length > 0 && (PRICE_RE.test(userText) || /\?/.test(userText))) {
    if (toolNames.has("note_missing_info")) return result("", [tc("note_missing_info", { question: userText.slice(0, 300) })]);
    return result(T.unknown[lang]);
  }

  return result(fill(T.greet[lang], { biz }));
}

/** Deterministic hashed bag-of-words embedding (stemmed tokens + character trigrams). */
function mockEmbed(text: string): number[] {
  const v = new Array(EMBEDDING_DIM).fill(0);
  const add = (feature: string, w: number) => {
    // nosemgrep: slotflow-weak-hash -- offline mock embedding, a stable feature hash, not security
    const h = createHash("md5").update(feature).digest();
    const idx = h.readUInt32LE(0) % EMBEDDING_DIM;
    v[idx] += h[4] & 1 ? w : -w;
  };
  for (const tok of tokenize(text)) {
    add("w:" + stem(tok), 1);
    const padded = `^${tok}$`;
    for (let i = 0; i + 3 <= padded.length; i++) add("c:" + padded.slice(i, i + 3), 0.3);
  }
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

export function createMockProvider(): LLMProvider {
  return {
    name: "mock",
    async chat(req) {
      // Load tests: answer after a delay like a hosted model's, so worker concurrency and queue age are realistic.
      if (loadTestMode()) await jittered(llmLatencyMs());
      return mockChat(req);
    },
    async embed(texts) {
      if (loadTestMode()) await jittered(llmLatencyMs() / 8);
      return texts.map(mockEmbed);
    },
    async transcribe() {
      return "";
    },
    async describeImage(_url, _model, language) {
      return language === "Russian" ? "[изображение]" : language === "Kazakh" ? "[сурет]" : "[image]";
    },
  };
}
