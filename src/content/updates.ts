import type { L10n } from "@/i18n/config";

export const UPDATES: { date: string; text: L10n<string[]> }[] = [
  {
    date: "2026-12-01",
    text: {
      en: ["Telegram channel, test chat with answer traces", "Leads, bookings and Telegram alerts", "Knowledge base from PDF, Word and links", "Contextual follow-ups with quiet hours", "ChatGPT / Claude connector (MCP) and REST API", "Interface in Kazakh, Russian and English"],
      ru: ["Канал Telegram, тестовый чат с разбором ответов", "Заявки, записи и уведомления в Telegram", "База знаний из PDF, Word и ссылок", "Дожимы по контексту с тихими часами", "Коннектор для ChatGPT / Claude (MCP) и REST API", "Интерфейс на казахском, русском и английском"],
      kk: ["Telegram арнасы, жауап талдауы бар сынақ чаты", "Өтінімдер, жазылулар және Telegram хабарландырулары", "PDF, Word және сілтемелерден білім базасы", "Тыныш сағаттары бар контекстік еске салулар", "ChatGPT / Claude коннекторы (MCP) және REST API", "Қазақ, орыс және ағылшын тілдеріндегі интерфейс"],
    },
  },
];
