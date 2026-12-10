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
