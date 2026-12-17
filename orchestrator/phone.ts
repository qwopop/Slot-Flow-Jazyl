import type { PhoneState } from "./phone-state";
import type { RunInput, RunState, Step } from "./types";

/** Minimal Telegram types: only what the phone pipeline reads. */
export interface TgUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type?: string };
    from?: { id: number };
    text?: string;
    voice?: { file_id: string; mime_type?: string; duration?: number; file_size?: number };
  };
}

export interface PhoneDeps {
  /** Chat ids (as strings) allowed to start or approve runs. Anyone else is ignored without a reply. */
  allowedChats: Set<string>;
  /** User ids (as strings) allowed to give orders in an allowed group chat. Empty: groups are refused, only private chats work. */
  allowedUsers?: Set<string>;
  /** Offset, duplicate keys, pending clarifications and the one-run-at-a-time flag. */
  state: PhoneState;
  /** Where merged work lands (the Deploy workflow ships main to it), shown when the run itself made no preview. */
  devUrl?: string;
  send(chatId: string, text: string): Promise<void>;
  downloadVoice(fileId: string): Promise<{ buf: Buffer; mime: string }>;
  transcribe(buf: Buffer, mime: string): Promise<string>;
  start(input: RunInput, onStep: (s: RunState, step: Step) => Promise<void>): Promise<RunState>;
  approve(runId: string): Promise<RunState>;
}

/** Telegram's own cap for one message; longer requests are refused rather than cut. */
const MAX_REQUEST_CHARS = 4000;
export const MAX_VOICE_BYTES = 20 * 1024 * 1024;

/**
 * Common credential shapes. A request that contains one is refused before it reaches a model, a GitHub issue or a
 * run trace: the issue and the PR are visible to the whole repository.
 */
export const SECRET_PATTERN = new RegExp(
  [
    String.raw`sk-[A-Za-z0-9_-]{20,}`, // OpenAI, OpenRouter
    String.raw`gh[pousr]_[A-Za-z0-9]{20,}`, // GitHub tokens
    String.raw`github_pat_[A-Za-z0-9_]{20,}`,
    String.raw`xox[baprs]-[A-Za-z0-9-]{16,}`, // Slack
    String.raw`AIza[0-9A-Za-z_-]{30,}`, // Google API keys (Gemini)
    String.raw`AKIA[0-9A-Z]{16}`, // AWS access key id
    String.raw`\b\d{8,10}:[A-Za-z0-9_-]{35}\b`, // Telegram bot token
    String.raw`-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----`,
    String.raw`\b(?:api[_-]?key|secret|token|password|passwd)\s*[:=]`,
  ].join("|"),
  "i",
);

const HELP = [
  "Send me a feature request or a bug report as text or a voice message.",
  "I will check it is worth building, write the spec, build it on a separate branch, run the tests and open a pull request.",
  "If I ask a question, just reply with the answer; /cancel drops the question.",
  "Reply `approve <run id>` to approve a finished run.",
  "Never send passwords, keys or customers' personal data: the request becomes a GitHub issue.",
].join("\n");

const ICON: Record<string, string> = { intake: "1/8 intake", pm: "2/8 spec", eng_review: "3/8 architecture review", repro: "4/8 reproducing the bug", dev: "4/8 building", qa: "5/8 tests", redteam: "6/8 red-team review", deploy_dev: "7/8 pull request", promote: "8/8 waiting for you" };

function previewLine(s: RunState, devUrl?: string) {
  if (s.preview) return `Dev: ${s.preview}`;
  if (s.previewError) return `Dev: deploy FAILED (${s.previewError})`;
  return devUrl ? `Dev: ${devUrl} after the pull request is merged (the Deploy workflow ships main there)` : "Dev: no dev environment configured";
}

export function summary(s: RunState, devUrl?: string): string {
  const head = s.issue ? `Issue #${s.issue.number}: ${s.issue.url}` : "";
  const cost = `Tokens: ${s.usage.tokensIn + s.usage.tokensOut}, cost: $${s.usage.costUsd.toFixed(2)}`;
  if (s.status === "awaiting_approval") {
    const checks = (s.qa?.checks ?? []).map((c) => `${c.skipped ? "–" : c.ok ? "✔" : "✘"} ${c.name}`).join("  ");
    return [`Ready for your review.`, head, `Pull request: ${s.pr?.url ?? "-"}`, `Checks: ${checks}`, previewLine(s, devUrl), cost, `Reply: approve ${s.id}`].filter(Boolean).join("\n");
  }
  if (s.status === "done") return [s.message ?? "Approved.", head, s.pr ? `Pull request: ${s.pr.url}` : "", cost].filter(Boolean).join("\n");
  if (s.status === "clarify") return [s.message ?? "I need more detail.", "Reply with the answer and I will continue (or /cancel).", cost].join("\n");
  return [s.message ?? `Run ended: ${s.status}`, head, cost].filter(Boolean).join("\n");
}

type TgMessage = NonNullable<TgUpdate["message"]>;

/**
 * Who may give orders. A private chat must be on the chat allow-list (its id is the user's id). In an allowed group
 * anyone in the group could type, so the sender must also be on the user allow-list; without one, groups are refused.
 */
function isAllowed(m: TgMessage, d: PhoneDeps): boolean {
  if (!d.allowedChats.has(String(m.chat.id))) return false;
  if (m.chat.type === "private") return true;
  return m.from !== undefined && (d.allowedUsers?.has(String(m.from.id)) ?? false);
}

/** The request in words: the text, or the transcript of a voice note. Null when the message has neither. */
async function requestText(chat: string, m: TgMessage, d: PhoneDeps): Promise<string | null> {
  const text = m.text?.trim();
  if (text) return text;
  if (!m.voice) return null;
  if ((m.voice.file_size ?? 0) > MAX_VOICE_BYTES) throw new Error("the voice message is over 20 MB");
  await d.send(chat, "Listening…");
  const { buf, mime } = await d.downloadVoice(m.voice.file_id);
  return (await d.transcribe(buf, m.voice.mime_type ?? mime)).trim();
}

/** Handles one Telegram update. Never throws: a failure is reported back to the chat. */
export async function handlePhoneUpdate(u: TgUpdate, d: PhoneDeps): Promise<void> {
  const m = u.message;
  if (!m) return;
  const chat = String(m.chat.id);
  if (!isAllowed(m, d)) return; // a stranger gets nothing: no reply, no run, no tokens

  try {
    const text = m.text?.trim();
    if (text && /^\/(start|help)\b/.test(text)) return await d.send(chat, HELP);
    if (text && /^\/cancel\b/.test(text)) {
      d.state.clearPending(chat);
      return await d.send(chat, "Cancelled. Send a new request whenever you like.");
    }
    // Telegram re-sends the last updates after a restart: the same message must never start a second run.
    if (!d.state.claim(`${chat}:${m.message_id}`)) return await d.send(chat, "I already handled this message.");
    const approve = text?.match(/^approve\s+(run-[a-z0-9-]+)$/i);
    if (approve) return await d.send(chat, summary(await d.approve(approve[1]), d.devUrl));
    if (d.state.busy) return await d.send(chat, "A run is already in progress. Send this again when it has finished.");

    const said = await requestText(chat, m, d);
    if (said === null) return await d.send(chat, HELP);
    if (!said) return await d.send(chat, "I could not make out any words. Please try again or type it.");
    if (m.voice) await d.send(chat, `I heard: "${said}"`);
    if (said.length > MAX_REQUEST_CHARS) return await d.send(chat, `That is too long. Please keep a request under ${MAX_REQUEST_CHARS} characters.`);
    if (SECRET_PATTERN.test(said)) return await d.send(chat, "That looks like it contains a password or a key, so I did not use it. Remove it and send the request again; never send secrets here.");

    // An answer to the intake's question continues the earlier request instead of starting from nothing.
    const earlier = d.state.pending(chat);
    const request = earlier ? `${earlier}\n\nAnswer to the clarifying question: ${said}` : said;
    d.state.clearPending(chat);

    d.state.busy = true;
    try {
      await d.send(chat, earlier ? "Thanks. Checking the request again with your answer…" : "Got it. Checking whether this is worth building…");
      const final = await d.start({ request, source: "phone", chatId: chat }, async (_state, step) => {
        if (step.next) await d.send(chat, `${ICON[step.next] ?? step.next}${step.note ? ` (${step.note.slice(0, 80)})` : ""}`);
      });
      if (final.status === "clarify") d.state.setPending(chat, request);
      await d.send(chat, summary(final, d.devUrl));
    } finally {
      d.state.busy = false;
    }
  } catch (e) {
    await d.send(chat, `Something went wrong: ${(e as Error).message.slice(0, 300)}`).catch(() => undefined);
  }
}

// ---------- speech to text ----------

type FetchFn = typeof fetch;

/**
 * Gemini transcribes the voice note (Telegram sends OGG/Opus). The default is a lite model: on 17 December gemini-3.5-flash
 * answered 503 after about 25 s, so the bot only showed a timeout (#328). `ORCH_STT_MODEL` picks another one.
 */
export function geminiTranscriber(apiKey: string, model = "gemini-3.1-flash-lite", f: FetchFn = fetch) {
  return async (buf: Buffer, mime: string): Promise<string> => {
    const res = await f(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({ contents: [{ parts: [{ text: "Transcribe this voice message word for word. Output only the transcript, in the language spoken." }, { inline_data: { mime_type: mime, data: buf.toString("base64") } }] }] }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`speech-to-text failed (${res.status})`);
    const j = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() ?? "";
  };
}

/** OpenAI Whisper, as an alternative when only an OpenAI key is available. */
export function whisperTranscriber(apiKey: string, f: FetchFn = fetch) {
  return async (buf: Buffer, mime: string): Promise<string> => {
    const form = new FormData();
    form.append("model", "whisper-1");
    form.append("file", new Blob([new Uint8Array(buf)], { type: mime }), mime.includes("ogg") ? "voice.ogg" : "voice.bin");
    const res = await f("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { authorization: `Bearer ${apiKey}` }, body: form, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`speech-to-text failed (${res.status})`);
    return (((await res.json()) as { text?: string }).text ?? "").trim();
  };
}

// ---------- Telegram transport ----------

/** Telegram Bot API over fetch. The token is part of every URL, so no error message ever carries a URL. */
export class TelegramTransport {
  constructor(private readonly token: string, private readonly f: FetchFn = fetch) {
    if (!token || /\s/.test(token)) throw new Error("a valid Telegram bot token is required");
  }

  private async call<T>(method: string, body: Record<string, unknown>, timeoutMs = 40_000): Promise<T> {
    let j: { ok: boolean; result: T; description?: string };
    try {
      const res = await this.f(`https://api.telegram.org/bot${this.token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
      j = (await res.json()) as typeof j;
    } catch {
      throw new Error(`telegram ${method}: request failed`);
    }
    if (!j.ok) throw new Error(`telegram ${method}: ${(j.description ?? "rejected").slice(0, 200)}`);
    return j.result;
  }

  updates(offset: number) {
    return this.call<TgUpdate[]>("getUpdates", { offset, timeout: 25, allowed_updates: ["message"] }, 40_000);
  }

  async send(chatId: string, text: string) {
    await this.call("sendMessage", { chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true });
  }

  async downloadVoice(fileId: string) {
    const file = await this.call<{ file_path?: string; file_size?: number }>("getFile", { file_id: fileId });
    const path = file.file_path ?? "";
    if (!path || path.startsWith("/") || path.split("/").includes("..")) throw new Error("telegram returned an invalid file path");
    if ((file.file_size ?? 0) > MAX_VOICE_BYTES) throw new Error("the voice message is over 20 MB");
    let res: Response;
    try {
      res = await this.f(`https://api.telegram.org/file/bot${this.token}/${path.split("/").map(encodeURIComponent).join("/")}`, { signal: AbortSignal.timeout(60_000) });
    } catch {
      throw new Error("voice download failed");
    }
    if (!res.ok) throw new Error(`voice download failed (${res.status})`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_VOICE_BYTES) throw new Error("the voice message is over 20 MB");
    return { buf, mime: "audio/ogg" };
  }
}
