import type { Locale } from "@/i18n/config";
import { hmacSha256 } from "../crypto";
import { sql } from "../db";
import { env } from "../env";
import { log } from "../logger";
import { enqueue } from "../queue";
import { safeFetch } from "../safe-fetch";
import * as telegram from "../channels/telegram";

export type NotificationKind = "lead" | "booking" | "handoff" | "limit" | "inactive" | "confirm" | "linked" | "info";

type Vars = Record<string, string | number | undefined | null>;

const TEXTS: Record<NotificationKind, Record<Locale, string>> = {
  lead: {
    en: "🟢 New lead — {project}\nName: {name}\nPhone: {phone}\nRequest: {request}\n\nOpen dialog: {link}",
    ru: "🟢 Новая заявка — {project}\nИмя: {name}\nТелефон: {phone}\nЗапрос: {request}\n\nОткрыть диалог: {link}",
    kk: "🟢 Жаңа өтінім — {project}\nАты: {name}\nТелефон: {phone}\nСұраныс: {request}\n\nДиалогты ашу: {link}",
  },
  booking: {
    en: "📅 New booking — {project}\n\n👤 {name}\n📞 {phone}\n💼 {service}\n🗓 {weekday}, {date}\n🕐 {time}–{end} ({duration} min)\n💬 {channel}\n\nAll bookings: {link}",
    ru: "📅 Новая запись — {project}\n\n👤 {name}\n📞 {phone}\n💼 {service}\n🗓 {weekday}, {date}\n🕐 {time}–{end} ({duration} мин)\n💬 {channel}\n\nВсе записи: {link}",
    kk: "📅 Жаңа жазылу — {project}\n\n👤 {name}\n📞 {phone}\n💼 {service}\n🗓 {weekday}, {date}\n🕐 {time}–{end} ({duration} мин)\n💬 {channel}\n\nБарлық жазылулар: {link}",
  },
  handoff: {
    en: "🙋 A customer needs a human — {project}\nReason: {reason}\nThe bot is silent until you press “Return to bot”.\n\nOpen dialog: {link}",
    ru: "🙋 Клиенту нужен человек — {project}\nПричина: {reason}\nБот молчит, пока вы не нажмёте «Вернуть боту».\n\nОткрыть диалог: {link}",
    kk: "🙋 Клиентке адам керек — {project}\nСебебі: {reason}\nСіз «Ботқа қайтару» батырмасын баспайынша бот үндемейді.\n\nДиалогты ашу: {link}",
  },
  limit: {
    en: "⚠️ {project}: today's free limit of {limit} AI replies is reached. AI replies are paused until tomorrow. Add your own API key in Usage to remove the limit.",
    ru: "⚠️ {project}: дневной бесплатный лимит в {limit} ответов ИИ исчерпан. Ответы ИИ на паузе до завтра. Добавьте свой API-ключ в разделе «Использование», чтобы снять лимит.",
    kk: "⚠️ {project}: бүгінгі {limit} AI-жауаптың тегін лимиті таусылды. AI-жауаптар ертеңге дейін тоқтатылды. Лимитті алып тастау үшін «Пайдалану» бөлімінде өз API-кілтіңізді қосыңыз.",
  },
  inactive: {
    en: "⏳ {project} has had no activity for a long time. Open the dashboard within 7 days or the bot and its data will be deleted.",
    ru: "⏳ В проекте {project} давно нет активности. Откройте панель управления в течение 7 дней, иначе бот и его данные будут удалены.",
    kk: "⏳ {project} жобасында ұзақ уақыт белсенділік жоқ. 7 күн ішінде басқару панелін ашыңыз, әйтпесе бот пен оның деректері жойылады.",
  },
  confirm: {
    en: "🔐 {project}: an AI assistant wants to send a message to a customer.\n\n“{text}”\n\nConfirmation code: {code}\nGive this code to the assistant only if you approve.",
    ru: "🔐 {project}: ИИ-ассистент хочет отправить сообщение клиенту.\n\n«{text}»\n\nКод подтверждения: {code}\nСообщите код ассистенту, только если одобряете.",
    kk: "🔐 {project}: AI-ассистент клиентке хабарлама жібергісі келеді.\n\n«{text}»\n\nРастау коды: {code}\nМақұлдасаңыз ғана кодты ассистентке айтыңыз.",
  },
  linked: {
    en: "✅ This chat will now receive notifications for {project}: new leads, bookings and handoff requests.",
    ru: "✅ Этот чат теперь будет получать уведомления проекта {project}: новые заявки, записи и запросы на подключение человека.",
    kk: "✅ Бұл чат енді {project} жобасының хабарландыруларын алады: жаңа өтінімдер, жазылулар және адамды қосу сұраулары.",
  },
  info: { en: "{text}", ru: "{text}", kk: "{text}" },
};

export function renderNotification(kind: NotificationKind, locale: Locale, vars: Vars): string {
  return TEXTS[kind][locale].replace(/\{(\w+)\}/g, (_, k) => {
    const v = vars[k];
    return v === undefined || v === null || v === "" ? "—" : String(v);
  });
}

/** Where the owner opens their saved bots (the secret admin link is never put in a message). */
export function dashboardLink(locale: string, conversationId?: string) {
  // The admin token is never put in notifications (Telegram chats can be shared); the owner opens their saved link.
  return `${env.appUrl}/${locale}/my-bots${conversationId ? `?c=${conversationId}` : ""}`;
}

/** Store a notification and deliver it to every linked Telegram chat (retries via the queue). */
export async function notifyOwner(projectId: string, kind: NotificationKind, vars: Vars) {
  const [p] = await sql`SELECT name, ui_language FROM projects WHERE id = ${projectId}`;
  if (!p) return;
  const text = renderNotification(kind, p.ui_language, { project: p.name, ...vars });
  const [n] = await sql`INSERT INTO notifications (project_id, kind, text) VALUES (${projectId}, ${kind}, ${text}) RETURNING id`;
  try {
    await deliverNotification(n.id);
  } catch (e) {
    log.warn("notification delivery failed, will retry", { projectId, kind, error: (e as Error).message });
    await enqueue("notify", { notificationId: n.id }, { runAt: new Date(Date.now() + 30_000) });
  }
}

export async function deliverNotification(notificationId: string) {
  const [n] = await sql`SELECT * FROM notifications WHERE id = ${notificationId}`;
  if (!n || n.delivered) return;
  const dests = await sql`SELECT chat_id FROM notification_destinations WHERE project_id = ${n.project_id}`;
  if (!dests.length || !env.notifyBotToken) {
    // Nowhere to deliver: it stays visible in the dashboard's notification feed.
    return;
  }
  for (const d of dests) await telegram.sendMessage(env.notifyBotToken, d.chat_id, n.text);
  await sql`UPDATE notifications SET delivered = true WHERE id = ${notificationId}`;
}

/** Signed outbound event webhooks configured by the owner (lead.created, booking.created, handoff.requested). */
export async function emitEvent(projectId: string, event: string, data: Record<string, unknown>) {
  const hooks = await sql`SELECT id FROM webhooks WHERE project_id = ${projectId} AND enabled AND ${event} = ANY(events)`;
  for (const h of hooks) {
    await enqueue("webhook.deliver", { webhookId: h.id, event, data, at: new Date().toISOString() }, { maxAttempts: 6 });
  }
}

export async function deliverWebhook(payload: { webhookId: string; event: string; data: Record<string, unknown>; at: string }) {
  const [h] = await sql`SELECT * FROM webhooks WHERE id = ${payload.webhookId}`;
  if (!h || !h.enabled) return;
  const body = JSON.stringify({ event: payload.event, created_at: payload.at, data: payload.data });
  const res = await safeFetch(h.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-SlotFlow-Event": payload.event, "X-SlotFlow-Signature": `sha256=${hmacSha256(h.secret, body)}` },
    body,
  }, { maxBytes: 64 * 1024, timeoutMs: 10000 });
  if (res.status >= 400) throw new Error(`webhook_http_${res.status}`);
}
