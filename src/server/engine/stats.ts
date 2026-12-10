import { sql } from "../db";
import { zonedParts, zonedToUtc } from "../time";

let cache: { at: number; value: { lastNightAnswers: number; from: string; to: string } } | null = null;

/** Real number of bot answers sent to customers last night (20:00-09:00 Almaty time), cached for 10 minutes. */
export async function lastNightAnswers(tz = "Asia/Almaty") {
  if (cache && Date.now() - cache.at < 10 * 60 * 1000) return cache.value;
  const now = new Date();
  const z = zonedParts(now, tz);
  const todayNine = zonedToUtc(z.year, z.month, z.day, 9, 0, tz);
  const end = now < todayNine ? new Date(todayNine.getTime() - 86400000) : todayNine;
  const start = new Date(end.getTime() - 13 * 3600000);
  const [r] = await sql`SELECT count(*)::int AS n FROM messages m JOIN conversations c ON c.id = m.conversation_id
    WHERE m.direction = 'out' AND m.sender = 'bot' AND c.channel NOT IN ('test','demo') AND m.created_at >= ${start} AND m.created_at < ${end}`;
  const value = { lastNightAnswers: r.n as number, from: start.toISOString(), to: end.toISOString() };
  cache = { at: Date.now(), value };
  return value;
}

export async function monthlyStats() {
  const [r] = await sql`SELECT
      count(*) FILTER (WHERE m.direction = 'in')::int AS customer_messages,
      count(*) FILTER (WHERE m.direction = 'in' AND (extract(hour FROM m.created_at AT TIME ZONE 'Asia/Almaty') >= 20 OR extract(hour FROM m.created_at AT TIME ZONE 'Asia/Almaty') < 9))::int AS night_messages
    FROM messages m JOIN conversations c ON c.id = m.conversation_id
    WHERE c.channel NOT IN ('test','demo') AND m.created_at > now() - interval '30 days'`;
  const [w] = await sql`SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (o.created_at - i.created_at))) AS median_wait
    FROM messages i JOIN LATERAL (
      SELECT created_at FROM messages o WHERE o.conversation_id = i.conversation_id AND o.direction = 'out' AND o.sender = 'bot' AND o.created_at > i.created_at ORDER BY o.created_at LIMIT 1
    ) o ON true JOIN conversations c ON c.id = i.conversation_id
    WHERE i.direction = 'in' AND c.channel NOT IN ('test','demo') AND i.created_at > now() - interval '30 days'`;
  return {
    customerMessages: r.customer_messages as number,
    nightShare: r.customer_messages ? Math.round((100 * r.night_messages) / r.customer_messages) : 0,
    medianWaitSeconds: w?.median_wait ? Math.round(Number(w.median_wait)) : null,
  };
}
