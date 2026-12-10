import { safeEqual } from "./crypto";
import { sql } from "./db";
import { env } from "./env";
import * as telegram from "./channels/telegram";
import { renderNotification } from "./engine/notify";

const HELP: Record<string, string> = {
  en: "Hi! I deliver notifications from SlotFlow bots. Open your bot's dashboard → Notifications and press “Connect Telegram”, or send /start CODE.",
  ru: "Привет! Я присылаю уведомления от ботов SlotFlow. Откройте панель вашего бота → «Уведомления» и нажмите «Подключить Telegram» или отправьте /start КОД.",
  kk: "Сәлем! Мен SlotFlow боттарының хабарландыруларын жіберемін. Ботыңыздың панелін ашыңыз → «Хабарландырулар» және «Telegram қосу» батырмасын басыңыз немесе /start КОД жіберіңіз.",
};

interface NotifyUpdate {
  message?: { chat: { id: number; type: string; title?: string; first_name?: string }; text?: string; from?: { language_code?: string } };
}

/**
 * Platform notification bot. The owner opens t.me/<bot>?start=<code> (or sends /start CODE in a group):
 * that chat becomes an alert destination for the project. /stop unlinks the chat from all projects.
 */
export async function handleNotifyBotUpdate(secretHeader: string | null, update: NotifyUpdate) {
  if (!env.notifyBotWebhookSecret || !secretHeader || !safeEqual(secretHeader, env.notifyBotWebhookSecret)) return { status: 401 };
  return processNotifyUpdate(update);
}

async function processNotifyUpdate(update: NotifyUpdate) {
  const m = update.message;
  if (!m?.text || !env.notifyBotToken) return { status: 200 };
  const chatId = String(m.chat.id);
  const lang = m.from?.language_code?.startsWith("ru") ? "ru" : m.from?.language_code?.startsWith("kk") ? "kk" : "en";
  const text = m.text.trim();
  const match = text.match(/^\/(?:start|link)(?:@\w+)?\s+([A-Z0-9]{6,12})$/i);
  if (match) {
    const [p] = await sql`SELECT id, name, ui_language FROM projects WHERE notify_code = ${match[1].toUpperCase()}`;
    if (!p) {
      await telegram.sendMessage(env.notifyBotToken, chatId, lang === "ru" ? "Код не найден. Проверьте его в панели бота." : lang === "kk" ? "Код табылмады. Оны бот панелінен тексеріңіз." : "Code not found. Check it in your bot's dashboard.");
      return { status: 200 };
    }
    const title = m.chat.title || m.chat.first_name || null;
    await sql`INSERT INTO notification_destinations (project_id, chat_id, title) VALUES (${p.id}, ${chatId}, ${title}) ON CONFLICT (project_id, chat_id) DO NOTHING`;
    await telegram.sendMessage(env.notifyBotToken, chatId, renderNotification("linked", p.ui_language, { project: p.name }));
    return { status: 200 };
  }
  if (/^\/stop/.test(text)) {
    await sql`DELETE FROM notification_destinations WHERE chat_id = ${chatId}`;
    await telegram.sendMessage(env.notifyBotToken, chatId, lang === "ru" ? "Уведомления отключены." : lang === "kk" ? "Хабарландырулар өшірілді." : "Notifications are turned off.");
    return { status: 200 };
  }
  if (m.chat.type === "private") await telegram.sendMessage(env.notifyBotToken, chatId, HELP[lang]);
  return { status: 200 };
}

let cachedUsername: string | null = null;
/** The notification bot's @username: from NOTIFY_BOT_USERNAME, otherwise asked from Telegram once (so only the token is needed). */
export async function notifyBotUsername(): Promise<string> {
  if (env.notifyBotUsername) return env.notifyBotUsername;
  if (!env.notifyBotToken) return "";
  if (cachedUsername === null) {
    try {
      cachedUsername = (await telegram.getMe(env.notifyBotToken)).username || "";
    } catch {
      return ""; // not cached: try again next time (bad token or Telegram unreachable)
    }
  }
  return cachedUsername;
}

let pollOffset: number | undefined;
let webhookCleared = false;
/**
 * Local development (no public https APP_URL): Telegram cannot call us, so the worker asks the notification bot for new
 * messages, exactly like it does for customers' bots. Returns how many updates were handled.
 */
export async function pollNotifyBotOnce(): Promise<number> {
  if (!env.notifyBotToken) return 0;
  try {
    if (!webhookCleared) {
      await telegram.deleteWebhook(env.notifyBotToken); // a leftover webhook would block getUpdates
      webhookCleared = true;
    }
    const updates = await telegram.getUpdates(env.notifyBotToken, pollOffset);
    for (const u of updates) {
      pollOffset = u.update_id + 1;
      await processNotifyUpdate(u as NotifyUpdate);
    }
    return updates.length;
  } catch {
    return 0; // bad token / no network: the dashboard simply keeps working without alerts
  }
}
