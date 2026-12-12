import { describe, expect, it } from "vitest";
import { assess, parseLog } from "../scripts/lib/cusdev";

// All data here is synthetic and lives only in this test; docs/product/cusdev-log.md holds real entries only.
type Over = Partial<Record<string, string>>;
function entry(n: number, o: Over = {}) {
  const f: Record<string, string> = {
    Date: "2026-01-02",
    Relationship: "stranger",
    Persona: `test business ${n}`,
    Messengers: "WhatsApp",
    "Messages per day": "20",
    "Answers by hand": "yes",
    "Tool used": "none",
    "Tool satisfaction": "n/a",
    "Lost customer story": '"synthetic story"',
    "Spend per month (USD)": "0",
    "Accepted price per month (USD)": "none",
    Commitment: "none",
    "Bot approval needed": "no",
    Quotes: '"synthetic quote"',
    ...o,
  };
  return `### Interview ${n}\n${Object.entries(f).map(([k, v]) => `- ${k}: ${v}`).join("\n")}\n`;
}
const log = (...entries: string[]) => `# Log\n\n${entries.join("\n")}`;
const many = (count: number, o: (n: number) => Over = () => ({})) => log(...Array.from({ length: count }, (_, i) => entry(i + 1, o(i + 1))));

describe("parseLog", () => {
  it("reads entries and ignores headings inside code fences", () => {
    const text = "```\n### Interview 99\n- Date: x\n```\n" + entry(1) + entry(2);
    const { entries, problems } = parseLog(text);
    expect(entries.map((e) => e.id)).toEqual([1, 2]);
    expect(problems).toEqual([]);
    expect(entries[0]).toMatchObject({ messagesPerDay: 20, answersByHand: true, toolUsed: "none", relationship: "stranger" });
  });

  it("reports missing fields and bad values per entry instead of guessing", () => {
    const bad = entry(1, { "Messages per day": "lots", Commitment: "maybe", Relationship: "cousin" }).replace("- Quotes: \"synthetic quote\"\n", "");
    const { entries, problems } = parseLog(log(bad));
    expect(entries).toHaveLength(0);
    expect(problems.join("\n")).toMatch(/Interview 1.*Messages per day/);
    expect(problems.join("\n")).toMatch(/Interview 1.*Commitment/);
    expect(problems.join("\n")).toMatch(/Interview 1.*Relationship/);
    expect(problems.join("\n")).toMatch(/Interview 1.*Quotes.*missing/);
  });
});

describe("assess", () => {
  it("does not count friends, family or classmates", () => {
    const r = assess(parseLog(many(16, (n) => (n <= 3 ? { Relationship: n === 1 ? "friend" : n === 2 ? "family" : "classmate" } : {}))).entries);
    expect(r.counted).toBe(13);
    expect(r.excluded).toBe(3);
    expect(r.enough).toBe(false);
  });

  it("is pending, not failed, until 15 real interviews exist", () => {
    const r = assess(parseLog(many(10)).entries);
    expect(r.enough).toBe(false);
    expect(r.signals.every((s) => s.verdict === "pending")).toBe(true);
  });

  it("applies the four kill gates from competitive-teardown.md at 15 interviews", () => {
    // Pain: 4 of 15 answer by hand more than 10 times a day -> kill. Gap: 5 happy tool users -> kill. Pay: 2 commitments -> kill. Trust: 8 want approval -> pivot.
    const r = assess(
      parseLog(
        many(15, (n) => ({
          "Messages per day": n <= 4 ? "30" : n === 5 ? "10" : "3",
          "Tool used": n >= 10 ? "SomeBot" : "none",
          "Tool satisfaction": n >= 10 ? "happy" : "n/a",
          Commitment: n <= 2 ? "loi" : "none",
          "Accepted price per month (USD)": n <= 2 ? "12" : "none",
          "Bot approval needed": n <= 8 ? "yes" : "no",
        })),
      ).entries,
    );
    const v = Object.fromEntries(r.signals.map((s) => [s.name, s]));
    expect(r.enough).toBe(true);
    expect(v.Pain).toMatchObject({ count: 4, verdict: "kill" }); // exactly 10 a day does not count: the gate says "more than 10"
    expect(v.Gap).toMatchObject({ count: 6, verdict: "kill" });
    expect(v["Willingness to pay"]).toMatchObject({ count: 2, verdict: "kill" });
    expect(v.Trust).toMatchObject({ count: 8, verdict: "kill" });
  });

  it("passes when the evidence is there; a price below $10 or a non-binding commitment is not willingness to pay", () => {
    const r = assess(
      parseLog(
        many(15, (n) => ({
          "Messages per day": "25",
          Commitment: n <= 3 ? "money" : n === 4 ? "time" : "none",
          "Accepted price per month (USD)": n <= 2 ? "10" : n === 3 ? "5" : n === 4 ? "15" : "none",
        })),
      ).entries,
    );
    const v = Object.fromEntries(r.signals.map((s) => [s.name, s]));
    expect(v.Pain).toMatchObject({ count: 15, verdict: "ok" });
    expect(v.Gap).toMatchObject({ count: 0, verdict: "ok" });
    expect(v["Willingness to pay"]).toMatchObject({ count: 2, verdict: "kill" }); // only 2 binding commitments at >= $10
  });
});
