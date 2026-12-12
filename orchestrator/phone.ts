import type { RunInput, RunState, Step } from "./types";

/** Minimal Telegram types: only what the phone pipeline reads. */
export interface TgUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number };
    text?: string;
    voice?: { file_id: string; mime_type?: string; duration?: number };
  };
}

export interface PhoneDeps {
  /** Chat ids (as strings) allowed to start or approve runs. Anyone else is ignored without a reply. */
  allowedChats: Set<string>;
  send(chatId: string, text: string): Promise<void>;
  downloadVoice(fileId: string): Promise<{ buf: Buffer; mime: string }>;
  transcribe(buf: Buffer, mime: string): Promise<string>;
  start(input: RunInput, onStep: (s: RunState, step: Step) => Promise<void>): Promise<RunState>;
  approve(runId: string): Promise<RunState>;
}

const HELP = [
  "Send me a feature request or a bug report as text or a voice message.",
  "I will check it is worth building, write the spec, build it on a separate branch, run the tests and open a pull request.",
  "Reply `approve <run id>` to approve a finished run.",
].join("\n");

const ICON: Record<string, string> = { intake: "1/8 intake", pm: "2/8 spec", eng_review: "3/8 architecture review", repro: "4/8 reproducing the bug", dev: "4/8 building", qa: "5/8 tests", redteam: "6/8 red-team review", deploy_dev: "7/8 pull request", promote: "8/8 waiting for you" };

export function summary(s: RunState): string {
  const head = s.issue ? `Issue #${s.issue.number}: ${s.issue.url}` : "";
  const cost = `Tokens: ${s.usage.tokensIn + s.usage.tokensOut}, cost: $${s.usage.costUsd.toFixed(2)}`;
  if (s.status === "awaiting_approval") {
    const checks = (s.qa?.checks ?? []).map((c) => `${c.ok ? "✔" : "✘"} ${c.name}`).join("  ");
    return [`Ready for your review.`, head, `Pull request: ${s.pr?.url ?? "-"}`, `Checks: ${checks}`, s.preview ? `Preview: ${s.preview}` : "Preview: no dev environment configured", cost, `Reply: approve ${s.id}`].filter(Boolean).join("\n");
  }
  if (s.status === "done") return [s.message ?? "Approved.", head, s.pr ? `Pull request: ${s.pr.url}` : "", cost].filter(Boolean).join("\n");
  return [s.message ?? `Run ended: ${s.status}`, head, cost].filter(Boolean).join("\n");
}

/** Handles one Telegram update. Never throws: a failure is reported back to the chat. */
export async function handlePhoneUpdate(u: TgUpdate, d: PhoneDeps): Promise<void> {
  const m = u.message;
  if (!m) return;
  const chat = String(m.chat.id);
  if (!d.allowedChats.has(chat)) return; // a stranger gets nothing: no reply, no tokens spent

  try {
    const text = m.text?.trim();
    if (text && /^\/(start|help)\b/.test(text)) return await d.send(chat, HELP);
    const approve = text?.match(/^approve\s+(run-[a-z0-9-]+)$/i);
    if (approve) return await d.send(chat, summary(await d.approve(approve[1])));

    let request = text;
    if (!request && m.voice) {
      await d.send(chat, "Listening…");
      const { buf, mime } = await d.downloadVoice(m.voice.file_id);
      request = (await d.transcribe(buf, mime)).trim();
      if (!request) return await d.send(chat, "I could not make out any words. Please try again or type it.");
      await d.send(chat, `I heard: "${request}"`);
    }
    if (!request) return await d.send(chat, HELP);

    await d.send(chat, "Got it. Checking whether this is worth building…");
    const final = await d.start({ request, source: "phone", chatId: chat }, async (state, step) => {
      if (step.next) await d.send(chat, `${ICON[step.next] ?? step.next}${step.note ? ` (${step.note.slice(0, 80)})` : ""}`);
      else if (state.status === "running") return;
    });
    await d.send(chat, summary(final));
  } catch (e) {
    await d.send(chat, `Something went wrong: ${(e as Error).message.slice(0, 300)}`).catch(() => undefined);
  }
}

// ---------- speech to text ----------

type FetchFn = typeof fetch;

/** Gemini transcribes the voice note (Telegram sends OGG/Opus). */
export function geminiTranscriber(apiKey: string, model = "gemini-3.5-flash", f: FetchFn = fetch) {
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

export class TelegramTransport {
  constructor(private readonly token: string, private readonly f: FetchFn = fetch) {}

  private async call<T>(method: string, body: Record<string, unknown>, timeoutMs = 40_000): Promise<T> {
    const res = await this.f(`https://api.telegram.org/bot${this.token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
    const j = (await res.json()) as { ok: boolean; result: T; description?: string };
    if (!j.ok) throw new Error(`telegram ${method}: ${j.description ?? res.status}`);
    return j.result;
  }

  updates(offset: number) {
    return this.call<TgUpdate[]>("getUpdates", { offset, timeout: 25, allowed_updates: ["message"] }, 40_000);
  }

  async send(chatId: string, text: string) {
    await this.call("sendMessage", { chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true });
  }

  async downloadVoice(fileId: string) {
    const file = await this.call<{ file_path: string }>("getFile", { file_id: fileId });
    const res = await this.f(`https://api.telegram.org/file/bot${this.token}/${file.file_path}`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`download failed (${res.status})`);
    return { buf: Buffer.from(await res.arrayBuffer()), mime: "audio/ogg" };
  }
}
