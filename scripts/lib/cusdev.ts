/**
 * Reads docs/product/cusdev-log.md and scores it against the kill / pivot gate in docs/product/competitive-teardown.md.
 * It counts what interviewers wrote; it never fills anything in. Anything it cannot read is reported, not guessed.
 */

export const REQUIRED_INTERVIEWS = 15;

const RELATIONSHIPS = ["stranger", "friend", "family", "classmate"] as const;
const SATISFACTION = ["happy", "unhappy", "n/a"] as const;
const COMMITMENTS = ["none", "intro", "time", "money", "loi"] as const;
const YES_NO = ["yes", "no", "unknown"] as const;

interface Entry {
  id: number;
  relationship: (typeof RELATIONSHIPS)[number];
  messagesPerDay: number;
  answersByHand: boolean;
  toolUsed: string;
  toolSatisfaction: (typeof SATISFACTION)[number];
  commitment: (typeof COMMITMENTS)[number];
  acceptedPrice: number | null;
  botApproval: (typeof YES_NO)[number];
}

const TEXT_FIELDS = ["Date", "Persona", "Messengers", "Lost customer story", "Quotes"] as const;

function oneOf<T extends string>(raw: string | undefined, allowed: readonly T[]): T | null {
  const v = raw?.trim().toLowerCase();
  return allowed.find((a) => a === v) ?? null;
}
function num(raw: string | undefined): number | null {
  const v = raw?.trim().toLowerCase();
  if (v === undefined || v === "" || !/^\d+(\.\d+)?$/.test(v)) return null;
  return Number(v);
}

/** Splits the log into `### Interview N` blocks, skipping everything inside code fences (the format guide lives in one). */
function blocks(text: string): { id: number; fields: Map<string, string> }[] {
  const out: { id: number; fields: Map<string, string> }[] = [];
  let fenced = false;
  let current: { id: number; fields: Map<string, string> } | null = null;
  for (const line of text.split("\n")) {
    if (line.trim().startsWith("```")) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const h = /^###\s+Interview\s+(\d+)\b/i.exec(line);
    if (h) {
      current = { id: Number(h[1]), fields: new Map() };
      out.push(current);
      continue;
    }
    if (/^#{1,3}\s/.test(line)) current = null;
    const f = current && /^-\s+([^:]+):\s*(.*)$/.exec(line);
    if (current && f) current.fields.set(f[1].trim().toLowerCase(), f[2].trim());
  }
  return out;
}

export function parseLog(text: string): { entries: Entry[]; problems: string[] } {
  const entries: Entry[] = [];
  const problems: string[] = [];
  for (const b of blocks(text)) {
    const get = (k: string) => b.fields.get(k.toLowerCase());
    const bad: string[] = [];
    for (const k of TEXT_FIELDS) if (!get(k)) bad.push(`${k} missing`);
    const relationship = oneOf(get("Relationship"), RELATIONSHIPS);
    if (!relationship) bad.push(`Relationship must be one of ${RELATIONSHIPS.join(" | ")}`);
    const messagesPerDay = num(get("Messages per day"));
    if (messagesPerDay === null) bad.push("Messages per day must be a number");
    const answersByHand = oneOf(get("Answers by hand"), ["yes", "no"] as const);
    if (!answersByHand) bad.push("Answers by hand must be yes | no");
    const toolUsed = get("Tool used");
    if (!toolUsed) bad.push("Tool used missing (write none if none)");
    const toolSatisfaction = oneOf(get("Tool satisfaction"), SATISFACTION);
    if (!toolSatisfaction) bad.push(`Tool satisfaction must be one of ${SATISFACTION.join(" | ")}`);
    if (num(get("Spend per month (USD)")) === null) bad.push("Spend per month (USD) must be a number");
    const price = get("Accepted price per month (USD)");
    const acceptedPrice = price?.trim().toLowerCase() === "none" ? null : num(price);
    if (price === undefined || (price.trim().toLowerCase() !== "none" && acceptedPrice === null)) bad.push("Accepted price per month (USD) must be a number or none");
    const commitment = oneOf(get("Commitment"), COMMITMENTS);
    if (!commitment) bad.push(`Commitment must be one of ${COMMITMENTS.join(" | ")}`);
    const botApproval = oneOf(get("Bot approval needed"), YES_NO);
    if (!botApproval) bad.push(`Bot approval needed must be one of ${YES_NO.join(" | ")}`);
    if (bad.length) {
      problems.push(`Interview ${b.id}: ${bad.join("; ")}`);
      continue;
    }
    entries.push({
      id: b.id,
      relationship: relationship!,
      messagesPerDay: messagesPerDay!,
      answersByHand: answersByHand === "yes",
      toolUsed: toolUsed!,
      toolSatisfaction: toolSatisfaction!,
      commitment: commitment!,
      acceptedPrice,
      botApproval: botApproval!,
    });
  }
  return { entries, problems };
}

type Verdict = "ok" | "kill" | "pending";
interface Signal {
  name: string;
  count: number;
  rule: string;
  verdict: Verdict;
}

export function assess(entries: Entry[]) {
  const real = entries.filter((e) => e.relationship === "stranger");
  const enough = real.length >= REQUIRED_INTERVIEWS;
  const decide = (killed: boolean): Verdict => (!enough ? "pending" : killed ? "kill" : "ok");
  const pain = real.filter((e) => e.answersByHand && e.messagesPerDay > 10).length;
  const gap = real.filter((e) => e.toolUsed.toLowerCase() !== "none" && e.toolSatisfaction === "happy").length;
  const pay = real.filter((e) => (e.commitment === "money" || e.commitment === "loi") && e.acceptedPrice !== null && e.acceptedPrice >= 10).length;
  const trust = real.filter((e) => e.botApproval === "yes").length;
  const signals: Signal[] = [
    { name: "Pain", count: pain, rule: "kill if fewer than 5 of 15 answer by hand more than 10 times a day", verdict: decide(pain < 5) },
    { name: "Gap", count: gap, rule: "kill if 5 or more already use a tool that answers and books for them and are happy", verdict: decide(gap >= 5) },
    { name: "Willingness to pay", count: pay, rule: "kill if fewer than 3 accept $10 a month or more with a deposit or signed LOI", verdict: decide(pay < 3) },
    // The teardown says "owners will not let a bot talk without approving each reply"; read here as: more than half of the interviewees.
    { name: "Trust", count: trust, rule: "pivot to draft-and-approve if more than half want to approve every reply", verdict: decide(trust * 2 > real.length) },
  ];
  return { counted: real.length, excluded: entries.length - real.length, enough, signals };
}
