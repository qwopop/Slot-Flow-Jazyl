import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeSql, sql } from "@/server/db";
import { POST as postEvent } from "@/app/api/events/route";
import { POST as postPilot } from "@/app/api/pilot/route";
import { handleTelegramWebhook } from "@/server/channels/telegram-service";
import { enableWebChannel, widgetSend } from "@/server/channels/web";
import { createProjectFromRequest } from "@/server/create-project";
import { funnelReport, recordActivityEvents, recordBrowserEvent, recordPilotRequest, recordProjectEvent } from "@/server/engine/funnel";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { PricingTiers } from "@/components/landing/PricingTiers";
import { getDict } from "@/i18n";
import { captureTelegram, drain, makeProject, resetDb, tgUpdate } from "./helpers";

vi.mock("@/server/captcha", () => ({ verifyCaptcha: async () => true }));
afterAll(closeSql);

const V = (n: number) => `visitor-${String(n).padStart(2, "0")}-aaaaaaaaaa`;
const json = (url: string, body: unknown, ip = "9.9.9.9") => new Request(`https://slotflow.test${url}`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) });

describe("acquisition funnel and pricing intent (#38, #39, #40)", () => {
  beforeEach(resetDb);
  afterEach(() => vi.useRealTimers());

  it("stores landing views and pricing clicks and reports intent per plan and source", async () => {
    await recordBrowserEvent({ event: "landing_view", visitorId: V(1), utm: { source: "instagram", medium: "cpc" } });
    await recordBrowserEvent({ event: "landing_view", visitorId: V(2), utm: { source: "instagram" } });
    await recordBrowserEvent({ event: "pricing_click", plan: "pro", visitorId: V(1), utm: { source: "instagram" } });
    await recordBrowserEvent({ event: "pricing_click", plan: "pro", visitorId: V(2), utm: { source: "instagram" } });
    await recordBrowserEvent({ event: "pricing_click", plan: "business", visitorId: V(3) });
    await recordPilotRequest({ plan: "pro", contact: "aigerim@example.kz", visitorId: V(1), utm: { source: "instagram" } });
    const r = await funnelReport();
    expect(r.intent).toEqual(expect.arrayContaining([
      { plan: "pro", source: "instagram", clicks: 2, visitors: 2, pilotRequests: 1 },
      { plan: "business", source: "direct", clicks: 1, visitors: 1, pilotRequests: 0 },
    ]));
    expect(r.bySource.find((s) => s.source === "instagram")!.counts.landing_view).toBe(2);
  });

  it("carries the UTM source of the sign-up to every later step of that bot", async () => {
    captureTelegram();
    await recordBrowserEvent({ event: "landing_view", visitorId: V(1), utm: { source: "widget", medium: "referral", campaign: "abc123" } });
    await recordBrowserEvent({ event: "landing_view", visitorId: V(2), utm: { source: "instagram" } });
    await recordBrowserEvent({ event: "landing_view", visitorId: V(3) });
    const { project, channel } = await makeProject(); // a real (telegram) channel: milestone recorded by the trigger
    await recordProjectEvent(project.id, "bot_created", { visitorId: V(1), utm: { source: "widget", medium: "referral", campaign: "abc123" } });
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(777001, "Hello"));
    await drain();
    const r = await funnelReport();
    const widget = r.bySource.find((s) => s.source === "widget")!;
    expect(widget.counts).toMatchObject({ landing_view: 1, bot_created: 1, channel_connected: 1, first_customer_reply: 1 });
    expect(widget.landingToBot).toBe(100);
    expect(r.bySource.find((s) => s.source === "instagram")!.landingToBot).toBe(0);
    expect(r.steps.find((s) => s.step === "bot_created")).toMatchObject({ count: 1, ofPrevious: 33.3, ofLanding: 33.3 });
  });

  it("records bot_created with the UTM parameters sent by the sign-up form", async () => {
    const res = await createProjectFromRequest(
      { description: "Dental clinic in Almaty", locale: "en", captcha: "x", visitorId: V(5), utm: { source: "widget", medium: "referral", campaign: "key1" } },
      "10.0.0.1",
    );
    const [row] = await sql`SELECT utm_source, utm_medium, utm_campaign, visitor_id FROM funnel_events WHERE event = 'bot_created' AND project_id = ${res.project.id}`;
    expect(row).toMatchObject({ utm_source: "widget", utm_medium: "referral", utm_campaign: "key1", visitor_id: V(5) });
  });

  it("marks channel_connected once, only for real channels (not the dashboard test chat)", async () => {
    const { project } = await makeProject();
    const events = async () => (await sql`SELECT event FROM funnel_events WHERE project_id = ${project.id} AND event = 'channel_connected'`).length;
    expect(await events()).toBe(1); // the Telegram channel of makeProject
    await enableWebChannel(project.id); // a second real channel does not repeat the milestone
    expect(await events()).toBe(1);
  });

  it("marks the first real customer reply once, from the website widget as well", async () => {
    const { project } = await makeProject({ prices: [["Cleaning", "25 000 ₸"]] });
    const ch = await enableWebChannel(project.id);
    await widgetSend(ch.public_key, "1.1.1.1", { session: "visitor-session-aaaaaaaaaa", text: "How much is cleaning?" });
    await drain();
    await widgetSend(ch.public_key, "1.1.1.1", { session: "visitor-session-aaaaaaaaaa", text: "And whitening?" });
    await drain();
    const rows = await sql`SELECT event FROM funnel_events WHERE project_id = ${project.id} AND event = 'first_customer_reply'`;
    expect(rows).toHaveLength(1);
  });

  it("writes day-1, day-3 and day-7 activity only when the bot answered a real customer in that window", async () => {
    captureTelegram();
    const { project, channel } = await makeProject();
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(777002, "Hello"));
    await drain();
    await sql`UPDATE projects SET created_at = now() - interval '9 days' WHERE id = ${project.id}`;
    // the customer wrote on day 1 and on day 7 after sign-up, not on day 3
    await sql`UPDATE messages SET created_at = ${new Date(Date.now() - 9 * 86400000 + 1 * 86400000 + 3600000)} WHERE project_id = ${project.id} AND direction = 'in'`;
    await sql`INSERT INTO messages (project_id, conversation_id, direction, sender, type, content, created_at)
      SELECT project_id, conversation_id, 'in', 'customer', 'text', 'again', ${new Date(Date.now() - 9 * 86400000 + 7 * 86400000 + 7200000)} FROM messages WHERE project_id = ${project.id} AND direction = 'in' LIMIT 1`;
    expect(await recordActivityEvents()).toBe(2);
    const got = (await sql`SELECT event FROM funnel_events WHERE project_id = ${project.id} AND event LIKE 'active_%' ORDER BY event`).map((r) => r.event);
    expect(got).toEqual(["active_d1", "active_d7"]);
    expect(await recordActivityEvents()).toBe(0); // idempotent
  });

  it("does not count the dashboard test chat or the landing demo as activity", async () => {
    const { project } = await makeProject();
    const [cust] = await sql`INSERT INTO customers (project_id, channel, external_id, name) VALUES (${project.id}, 'test', 't1', 'Test') RETURNING id`;
    const [conv] = await sql`INSERT INTO conversations (project_id, customer_id, channel, is_test, language) VALUES (${project.id}, ${cust.id}, 'test', true, 'en') RETURNING id`;
    await sql`UPDATE projects SET created_at = now() - interval '3 days' WHERE id = ${project.id}`;
    await sql`INSERT INTO messages (project_id, conversation_id, direction, sender, type, content, created_at) VALUES (${project.id}, ${conv.id}, 'in', 'customer', 'text', 'x', ${new Date(Date.now() - 2 * 86400000 + 3600000)})`;
    expect(await recordActivityEvents()).toBe(0);
  });

  it("POST /api/events accepts only whitelisted events and clean UTM values", async () => {
    expect((await postEvent(json("/api/events", { event: "landing_view", visitorId: V(1), utm: { source: "tiktok" } }))).status).toBe(200);
    expect((await postEvent(json("/api/events", { event: "bot_created" }))).status).toBe(400); // server-side milestones cannot be forged
    expect((await postEvent(json("/api/events", { event: "landing_view", utm: { source: "<script>alert(1)</script>" } }))).status).toBe(400);
    expect((await postEvent(json("/api/events", { event: "pricing_click", plan: "enterprise" }))).status).toBe(400);
    expect((await postEvent(new Request("https://slotflow.test/api/events", { method: "POST", body: "{not json" }))).status).toBe(400);
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM funnel_events`;
    expect(n).toBe(1);
  });

  it("rate limits the event beacon per IP", async () => {
    // The limiter's windows are aligned to the clock; pin the clock inside one so the loop never crosses hh:mm:00 (#204).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T12:00:30Z"));
    let last = 200;
    for (let i = 0; i < 62; i++) last = (await postEvent(json("/api/events", { event: "landing_view" }, "7.7.7.7"))).status;
    expect(last).toBe(429);
  });

  it("POST /api/pilot stores a contact for paid plans only, and keeps it out of the funnel table", async () => {
    expect((await postPilot(json("/api/pilot", { plan: "pro", contact: "@aigerim", visitorId: V(1), utm: { source: "instagram" } }))).status).toBe(200);
    expect((await postPilot(json("/api/pilot", { plan: "free", contact: "@aigerim" }))).status).toBe(400);
    expect((await postPilot(json("/api/pilot", { plan: "pro", contact: "x" }))).status).toBe(400);
    const [row] = await sql`SELECT plan, contact, utm_source FROM pilot_requests`;
    expect(row).toEqual({ plan: "pro", contact: "@aigerim", utm_source: "instagram" });
    const cols = (await sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'funnel_events'`).map((c) => c.column_name);
    expect(cols).not.toEqual(expect.arrayContaining(["contact"]));
    expect(cols).not.toEqual(expect.arrayContaining(["ip", "ip_hash"]));
  });

  it("accepts the agency plan (#237): click and pilot request are stored and reported beside the other plans", async () => {
    expect((await postEvent(json("/api/events", { event: "pricing_click", plan: "agency", visitorId: V(4), utm: { source: "instagram" } }))).status).toBe(200);
    expect((await postPilot(json("/api/pilot", { plan: "agency", contact: "@agency_kz", visitorId: V(4), utm: { source: "instagram" } }))).status).toBe(200);
    await recordBrowserEvent({ event: "pricing_click", plan: "pro", visitorId: V(5) });
    const r = await funnelReport();
    expect(r.intent).toEqual(expect.arrayContaining([
      { plan: "agency", source: "instagram", clicks: 1, visitors: 1, pilotRequests: 1 },
      { plan: "pro", source: "direct", clicks: 1, visitors: 1, pilotRequests: 0 },
    ]));
    // The old plans stay valid and an unknown plan is still refused.
    expect((await postPilot(json("/api/pilot", { plan: "enterprise", contact: "@agency_kz" }))).status).toBe(400);
  });

  it("renders the agency row with its per-account price in all three languages (#237)", () => {
    for (const lang of ["en", "kk", "ru"] as const) {
      const t = getDict(lang).pricing;
      const html = renderToStaticMarkup(createElement(PricingTiers, { t, createHref: `/${lang}/create` }));
      expect(html).toContain('data-testid="agency-plan"');
      expect(html).toContain('data-plan="agency"');
      expect(html).toContain("15 000 ₸");
      expect(html).toContain(t.agency.per);
      expect(html).toContain(t.pro.price);
    }
  });

  it("limits pilot requests to five an hour per IP", async () => {
    // Same as the beacon test, for the hourly window (#204).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T12:30:00Z"));
    let last = 200;
    for (let i = 0; i < 6; i++) last = (await postPilot(json("/api/pilot", { plan: "pro", contact: `user${i}@example.kz` }, "8.8.8.8"))).status;
    expect(last).toBe(429);
  });

  it("keeps funnel history when an inactive bot is deleted", async () => {
    const { project } = await makeProject();
    await recordProjectEvent(project.id, "bot_created", { utm: { source: "instagram" } });
    await sql`DELETE FROM projects WHERE id = ${project.id}`;
    const r = await funnelReport();
    expect(r.bySource.find((s) => s.source === "instagram")!.counts.bot_created).toBe(1);
  });
});
