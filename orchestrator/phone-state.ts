import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

interface Saved {
  /** Next Telegram update id to ask for: the bot does not see an update twice after a restart. */
  offset: number;
  /** `chat:message` keys of messages already accepted, newest last (bounded). */
  seen: string[];
  /** Per chat: the request that is waiting for an answer to the intake's clarifying question. */
  pending: Record<string, string>;
}

const MAX_SEEN = 1000;

/**
 * The phone bot's own small state: the polling offset, duplicate-message keys and pending clarifications.
 * Kept in a JSON file (mode 0600, atomic write) when a path is given, in memory otherwise (tests).
 * It never stores voice audio or tokens. `busy` is deliberately not saved: after a restart no run is in progress.
 */
export class PhoneState {
  busy = false;
  private data: Saved = { offset: 0, seen: [], pending: {} };

  constructor(private readonly file?: string) {
    if (file && existsSync(file)) this.data = { ...this.data, ...(JSON.parse(readFileSync(file, "utf8")) as Partial<Saved>) };
  }

  private save() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file + ".tmp", JSON.stringify(this.data), { mode: 0o600 });
    renameSync(this.file + ".tmp", this.file);
    chmodSync(this.file, 0o600);
  }

  offset() {
    return this.data.offset;
  }

  setOffset(updateId: number) {
    this.data.offset = updateId + 1;
    this.save();
  }

  /** Records a message as handled. False when it was handled before (Telegram re-sends unconfirmed updates after a restart). */
  claim(key: string): boolean {
    if (this.data.seen.includes(key)) return false;
    this.data.seen = [...this.data.seen, key].slice(-MAX_SEEN);
    this.save();
    return true;
  }

  pending(chat: string): string | undefined {
    return this.data.pending[chat];
  }

  setPending(chat: string, request: string) {
    this.data.pending = { ...this.data.pending, [chat]: request };
    this.save();
  }

  clearPending(chat: string) {
    if (!(chat in this.data.pending)) return;
    this.data.pending = Object.fromEntries(Object.entries(this.data.pending).filter(([c]) => c !== chat));
    this.save();
  }
}
