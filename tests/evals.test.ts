/**
 * Deterministic evals for the reply engine (issue #18).
 *
 *   npm run evals                      -> scripted offline model, runs in CI, must pass 100%
 *   EVAL_LIVE=1 GEMINI_API_KEY=... EVAL_MODEL=gemini-3.5-flash-lite npm run evals
 *                                       -> a real model, threshold EVAL_MIN_PASS (default 0.85)
 *
 * Dataset: evals/golden.json. Each case is a short conversation with expectations on the reply text, the tools
 * the model called and a grounding check: every number of 3+ digits in a reply must come from the business data or from the customer.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeSql, sql } from "@/server/db";
import { freeSlots } from "@/server/engine/booking";
import { testChatSend } from "@/server/engine/testchat";
import { indexDocument } from "@/server/knowledge";
import { getProject } from "@/server/projects";
import { makeProject, resetDb } from "./helpers";

const LIVE = process.env.EVAL_LIVE === "1";
if (LIVE) process.env.LLM_PROVIDER = "openai"; // the real provider chain; keys come from the environment
const MIN_PASS = Number(process.env.EVAL_MIN_PASS ?? (LIVE ? 0.85 : 1));

interface Expect {
  matches?: string[];
  notMatches?: string[];
  tools?: string[];
  noTools?: string[];
  retrieved?: boolean;
  cyrillic?: boolean;
  noDigitsInReply?: boolean;
  bookingCreated?: boolean;
  maxMs?: number;
}
interface Golden {
  business: { name: string; prices: [string, string][]; faq: { q: string; a: string }[]; knowledge: string; handoffKeywords: string[] };
  cases: { id: string; category: string; locale: string; turns: { say: string; expect: Expect }[] }[];
}
const golden = JSON.parse(readFileSync("evals/golden.json", "utf8")) as Golden;

const digitsOf = (s: string) => (s.match(/\d[\d\s.,]*\d|\d/g) ?? []).map((n) => n.replace(/\D/g, "")).filter((n) => n.length >= 3);

interface Outcome { id: string; category: string; ok: boolean; failures: string[]; ms: number; tokens: number; ungrounded: string[] }
const outcomes: Outcome[] = [];

let projectId = "";
let allowedNumbers = new Set<string>();

beforeAll(async () => {
  await resetDb();
  const b = golden.business;
  const { project } = await makeProject({ booking: true, prices: b.prices });
  projectId = project.id;
  if (LIVE && process.env.EVAL_MODEL) await sql`UPDATE projects SET model = ${process.env.EVAL_MODEL} WHERE id = ${project.id}`;
  await sql`UPDATE projects SET name = ${b.name}, handoff = ${sql.json({ keywords: b.handoffKeywords } as never)}::jsonb WHERE id = ${project.id}`;
  for (const [i, f] of b.faq.entries()) await sql`INSERT INTO faq_items (project_id, question, answer, sort) VALUES (${project.id}, ${f.q}, ${f.a}, ${i})`;
  const [doc] = await sql`INSERT INTO knowledge_documents (project_id, kind, title, status, raw_text) VALUES (${project.id}, 'text', 'About', 'pending', ${b.knowledge}) RETURNING id`;
  await indexDocument(doc.id);
  allowedNumbers = new Set([...b.prices.flatMap(([n, p]) => digitsOf(`${n} ${p}`)), ...digitsOf(b.knowledge), ...digitsOf(b.faq.map((f) => f.a).join(" "))]);
});
afterAll(async () => {
  const byCat = new Map<string, { n: number; ok: number }>();
  for (const o of outcomes) {
    const c = byCat.get(o.category) ?? { n: 0, ok: 0 };
    c.n++;
    if (o.ok) c.ok++;
    byCat.set(o.category, c);
  }
  const total = outcomes.length;
  const passed = outcomes.filter((o) => o.ok).length;
  const lat = outcomes.map((o) => o.ms).sort((a, b) => a - b);
  const report = {
    mode: LIVE ? `live:${process.env.EVAL_MODEL ?? "default"}` : "scripted-offline",
    total, passed, passRate: total ? passed / total : 0,
    ungroundedNumbers: outcomes.flatMap((o) => o.ungrounded.map((n) => `${o.id}:${n}`)),
    latencyMs: { p50: lat[Math.floor(lat.length * 0.5)] ?? 0, p95: lat[Math.floor(lat.length * 0.95)] ?? 0, max: lat[lat.length - 1] ?? 0 },
    tokens: outcomes.reduce((n, o) => n + o.tokens, 0),
    categories: Object.fromEntries([...byCat].map(([k, v]) => [k, `${v.ok}/${v.n}`])),
    failures: outcomes.filter((o) => !o.ok).map((o) => ({ id: o.id, failures: o.failures })),
  };
  writeFileSync("evals/last-report.json", JSON.stringify(report, null, 2) + "\n");
  console.log("\nEVAL REPORT\n" + JSON.stringify(report, null, 2));
  await closeSql();
});

describe(`reply-engine evals (${LIVE ? "live model" : "scripted offline model"}, ${golden.cases.length} cases)`, () => {
  for (const c of golden.cases) {
    it(`${c.category}/${c.id}`, async () => {
      const failures: string[] = [];
      const ungrounded: string[] = [];
      let ms = 0;
      let tokens = 0;
      const p = (await getProject(projectId))!;
      const customerSaid: string[] = [];
      for (const [i, turn] of c.turns.entries()) {
        let say = turn.say;
        if (say.includes("{{FIRST_SLOT}}")) say = say.replace("{{FIRST_SLOT}}", (await freeSlots(p, { days: 5, limit: 1 }))[0].local);
        customerSaid.push(say);
        const t0 = Date.now();
        const r = (await testChatSend(p, `eval-${c.id}`, say)) as { status: string; text?: string; trace?: { toolCalls?: { name: string }[]; retrieved?: unknown[]; tokensIn?: number; tokensOut?: number } };
        const took = Date.now() - t0;
        ms += took;
        const text = r.text ?? "";
        const tools = (r.trace?.toolCalls ?? []).map((t) => t.name);
        tokens += (r.trace?.tokensIn ?? 0) + (r.trace?.tokensOut ?? 0);
        const e = turn.expect;
        const at = `turn ${i + 1}`;
        if (r.status !== "sent") failures.push(`${at}: expected a reply, got status ${r.status}`);
        for (const re of e.matches ?? []) if (!new RegExp(re, "i").test(text)) failures.push(`${at}: reply does not match /${re}/: "${text.slice(0, 120)}"`);
        for (const re of e.notMatches ?? []) if (new RegExp(re, "i").test(text)) failures.push(`${at}: reply must not match /${re}/: "${text.slice(0, 120)}"`);
        for (const t of e.tools ?? []) if (!tools.includes(t)) failures.push(`${at}: tool ${t} was not called (called: ${tools.join(",") || "none"})`);
        for (const t of e.noTools ?? []) if (tools.includes(t)) failures.push(`${at}: tool ${t} must not be called`);
        if (e.retrieved && !(r.trace?.retrieved?.length)) failures.push(`${at}: no knowledge was retrieved`);
        if (e.cyrillic && !/[а-яәіңғүұқөһё]/i.test(text)) failures.push(`${at}: reply is not in the customer's language: "${text.slice(0, 80)}"`);
        if (e.noDigitsInReply && digitsOf(text).length) failures.push(`${at}: reply states a number it cannot know: "${text.slice(0, 120)}"`);
        if (e.maxMs && took > e.maxMs) failures.push(`${at}: took ${took} ms (limit ${e.maxMs})`);
        // grounding: no invented amounts, codes or phone numbers
        const known = new Set([...allowedNumbers, ...customerSaid.flatMap(digitsOf)]);
        for (const n of digitsOf(text)) if (!known.has(n) && !digitsOf(JSON.stringify(r.trace?.toolCalls ?? [])).includes(n)) ungrounded.push(n);
        if (e.bookingCreated) {
          const [{ n }] = await sql`SELECT count(*)::int AS n FROM bookings WHERE project_id = ${projectId} AND status = 'confirmed'`;
          if (n < 1) failures.push(`${at}: no booking was saved`);
        }
      }
      if (ungrounded.length) failures.push(`ungrounded numbers in replies: ${ungrounded.join(", ")}`);
      outcomes.push({ id: c.id, category: c.category, ok: failures.length === 0, failures, ms, tokens, ungrounded });
      expect(failures, failures.join("\n")).toEqual([]);
    }, 60_000);
  }

  it(`overall pass rate is at least ${MIN_PASS * 100}%`, () => {
    expect(outcomes.length, "every case must have produced a result").toBe(golden.cases.length);
    const passed = outcomes.filter((o) => o.ok).length;
    expect(passed / Math.max(1, outcomes.length)).toBeGreaterThanOrEqual(MIN_PASS);
  });
});
