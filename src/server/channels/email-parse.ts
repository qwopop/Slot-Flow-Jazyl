/** Pure helpers for email: quoting, automated-mail detection, subjects. No I/O, so they are easy to test. */

const QUOTE_HEADERS = [
  /^on .{5,200}wrote:\s*$/i,
  /^.{5,200}\s(написал|написала|пишет)\(?а?\)?:\s*$/i,
  /^[-_ ]*original message[-_ ]*$/i,
  /^[-_ ]*(исходное|пересылаемое) сообщение[-_ ]*$/i,
  /^-{3,}\s*forwarded message\s*-{3,}$/i,
  /^(from|от):\s.+/i, // start of a pasted header block
  /^_{5,}$/,
];

/** The new text of a reply: drops quoted history, "On … wrote:" blocks and the signature delimiter. */
export function stripQuotedReply(raw: string): string {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^-- ?$/.test(line)) break; // signature delimiter
    // "On Mon, 1 Jan 2026, John wrote:" sometimes wraps over two lines
    const joined = `${line} ${lines[i + 1] ?? ""}`.trim();
    if (kept.length && (QUOTE_HEADERS.some((r) => r.test(line.trim())) || (/^on /i.test(line.trim()) && /wrote:\s*$/i.test(joined) && !/wrote:\s*$/i.test(line)))) break;
    if (/^\s*>/.test(line)) continue;
    kept.push(line);
  }
  const text = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return text || raw.replace(/\s+\n/g, "\n").trim();
}

export interface MailHeaders {
  get(name: string): unknown;
}

const AUTOMATED_SENDER = /^(no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer-daemon|postmaster|bounce[s]?|notifications?|alerts?)([-_.+@]|$)/i;

/** True for bounces, newsletters, out-of-office and other machine mail that must never get an AI reply (avoids mail loops). */
export function isAutomatedMail(headers: MailHeaders, fromAddress: string, ownAddress: string): boolean {
  const from = fromAddress.toLowerCase();
  if (from === ownAddress.toLowerCase()) return true;
  if (AUTOMATED_SENDER.test(from.split("@")[0] + "@")) return true;
  const str = (n: string) => {
    const v = headers.get(n);
    return v == null ? "" : String(typeof v === "object" && "value" in (v as object) ? (v as { value: unknown }).value : v).toLowerCase();
  };
  const auto = str("auto-submitted");
  if (auto && auto !== "no") return true;
  if (/^(bulk|list|junk|auto_reply)$/.test(str("precedence"))) return true;
  for (const h of ["list" /* mailparser groups List-Id / List-Unsubscribe under "list" */, "list-id", "list-unsubscribe", "x-autoreply", "x-autorespond", "x-auto-response-suppress", "x-failed-recipients"]) if (str(h)) return true;
  if (/multipart\/report/.test(str("content-type"))) return true;
  return false;
}

export function cleanSubject(subject: string | undefined | null): string {
  return (subject ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
}

export function replySubject(subject: string | undefined | null): string {
  const s = cleanSubject(subject);
  if (!s) return "Re:";
  return /^(re|ответ|fwd?)\s*:/i.test(s) ? s : `Re: ${s}`;
}

/** The text the AI sees: the subject (first message of a thread) and the new body. */
export function buildContent(subject: string, body: string, attachments: string[], isReplyInThread: boolean): string {
  const parts: string[] = [];
  if (subject && !isReplyInThread) parts.push(`Subject: ${subject}`);
  if (body) parts.push(body);
  if (attachments.length) parts.push(`[attachments not read: ${attachments.slice(0, 5).join(", ")}]`);
  return parts.join("\n\n").slice(0, 8000);
}

export function normalizeAddress(a: string): string {
  return a.trim().toLowerCase();
}
