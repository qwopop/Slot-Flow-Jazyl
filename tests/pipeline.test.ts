import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql, closeSql } from "@/server/db";
import { handleTelegramWebhook } from "@/server/channels/telegram-service";
import { processDueFollowups } from "@/server/engine/followups";
import { usageToday } from "@/server/engine/usage";
import { getProject } from "@/server/projects";
import { zonedToUtc } from "@/server/time";
import { captureTelegram, drain, makeProject, resetDb, tgUpdate } from "./helpers";

afterAll(closeSql);

describe("core pipeline (Telegram, end to end with the offline provider)", () => {
  beforeEach(resetDb);

  it("answers a price question in the customer's language, captures a lead, follows up, hands off, and counts usage", async () => {
    const sent = captureTelegram();
    const { project, channel } = await makeProject({ prices: [["Профессиональная чистка зубов", "25 000 ₸"], ["Teeth whitening / Тістерді ағарту", "60 000 ₸"]] });
    const chat = 777001;

    // 1. A customer asks a price at night (Russian)
    const r1 = await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(chat, "Здравствуйте! Сколько стоит чистка зубов?"));
    expect(r1).toEqual({ status: 200, result: "queued" });
    await drain();
    expect(sent).toHaveLength(1);
    expect(sent[0].chatId).toBe(String(chat));
    expect(sent[0].text).toContain("25 000 ₸");
    expect(sent[0].text).toMatch(/стоит/);

    // 2. Kazakh question gets a Kazakh answer
    const r2 = await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(chat, "Тістерді ағарту қанша тұрады?"));
    expect(r2.result).toBe("queued");
    await drain();
    expect(sent).toHaveLength(2);
    expect(sent[1].text).toContain("60 000 ₸");
    expect(sent[1].text).toMatch(/бағасы/);

    // 3. The customer leaves a phone number: lead card + owner notification
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(chat, "Меня зовут Айгерим, мой номер +7 701 234 56 78"));
    await drain();
    const leads = await sql`SELECT * FROM leads WHERE project_id = ${project.id}`;
    expect(leads).toHaveLength(1);
    expect(leads[0].phone).toBe("+77012345678");
    expect(leads[0].name).toBe("Айгерим");
    const notes = await sql`SELECT kind, text FROM notifications WHERE project_id = ${project.id} ORDER BY created_at`;
    expect(notes.map((n) => n.kind)).toContain("lead");
    expect(notes.find((n) => n.kind === "lead")!.text).toContain("+77012345678");
    expect(sent[2].text).toMatch(/Спасибо/);

    // 4. The customer goes silent: a contextual reminder is scheduled and sent (outside quiet hours)
    const [fj] = await sql`SELECT * FROM followup_jobs WHERE project_id = ${project.id} AND status = 'scheduled'`;
    expect(fj).toBeTruthy();
    expect(new Date(fj.run_at).getTime()).toBeGreaterThan(Date.now() + 50 * 60000);
    const noonTomorrow = zonedToUtc(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, new Date().getUTCDate() + 1, 12, 0, "Asia/Almaty");
    await sql`UPDATE followup_jobs SET run_at = ${new Date(noonTomorrow.getTime() - 1000)} WHERE id = ${fj.id}`;
    const nSent = await processDueFollowups(20, noonTomorrow);
    expect(nSent).toBe(1);
    expect(sent).toHaveLength(4);
    const [fmsg] = await sql`SELECT * FROM messages WHERE project_id = ${project.id} AND is_followup`;
    expect(fmsg.content).toMatch(/Здравствуйте ещё раз/);
    // next step (1 day) scheduled
    const next = await sql`SELECT step FROM followup_jobs WHERE project_id = ${project.id} AND status = 'scheduled'`;
    expect(next.map((x) => x.step)).toEqual([1]);

    // 5. A complex request triggers handoff; the bot then stays silent
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(chat, "Хочу поговорить с менеджером, у меня жалоба"));
    await drain();
    const [conv] = await sql`SELECT * FROM conversations WHERE project_id = ${project.id}`;
    expect(conv.mode).toBe("human");
    expect(conv.needs_human).toBe(true);
    expect((await sql`SELECT kind FROM notifications WHERE project_id = ${project.id} AND kind = 'handoff'`).length).toBe(1);
    const countBefore = sent.length;
    const r6 = await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(chat, "Алло?"));
    expect(r6.result).toBe("human_mode");
    await drain();
    expect(sent.length).toBe(countBefore);
    // follow-ups are cancelled in human mode
    expect((await sql`SELECT 1 FROM followup_jobs WHERE project_id = ${project.id} AND status = 'scheduled'`).length).toBe(0);

    // 6. Usage counter reflects every AI reply (3 replies + 1 follow-up + 1 handoff message)
    const usage = await usageToday((await getProject(project.id))!);
    expect(usage.used).toBe(5);
    const outCount = await sql`SELECT count(*)::int AS n FROM messages WHERE project_id = ${project.id} AND direction = 'out'`;
    expect(outCount[0].n).toBe(usage.used);
  });

  it("deduplicates Telegram retries and rejects a wrong webhook secret", async () => {
    const sent = captureTelegram();
    const { channel } = await makeProject();
    const upd = tgUpdate(555, "Hello");
    expect((await handleTelegramWebhook(channel.id, "nope", upd)).status).toBe(401);
    expect((await handleTelegramWebhook(channel.id, "whsecret", upd)).result).toBe("queued");
    expect((await handleTelegramWebhook(channel.id, "whsecret", upd)).result).toBe("duplicate");
    await drain();
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toMatch(/Hello! I'm the assistant of Smile Dental/);
  });

  it("debounces several messages in a row into one answer", async () => {
    const sent = captureTelegram();
    const { channel } = await makeProject({ prices: [["Teeth whitening", "60 000 ₸"]] });
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(42, "Hi"));
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(42, "how much is teeth whitening?"));
    const jobs = await sql`SELECT count(*)::int AS n FROM jobs WHERE type = 'reply' AND status = 'pending'`;
    expect(jobs[0].n).toBe(1);
    await drain();
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("60 000 ₸");
  });

  it("returns control to the bot after human takeover", async () => {
    const sent = captureTelegram();
    const { project, channel } = await makeProject({ prices: [["Teeth whitening", "60 000 ₸"]] });
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(9, "I want to talk to a manager"));
    await drain();
    await sql`UPDATE conversations SET mode = 'ai', needs_human = false WHERE project_id = ${project.id}`;
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(9, "How much is teeth whitening?"));
    await drain();
    expect(sent.at(-1)!.text).toContain("60 000 ₸");
  });

  it("never invents a missing price: records the question and hands off", async () => {
    const sent = captureTelegram();
    const { project, channel } = await makeProject({ prices: [["Dental implant", ""]] });
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(10, "How much is a dental implant?"));
    await drain();
    expect(sent[0].text).toMatch(/clarify/);
    expect(sent[0].text).not.toMatch(/\d/);
    const q = await sql`SELECT question FROM unanswered_questions WHERE project_id = ${project.id}`;
    expect(q[0].question).toMatch(/implant/);
  });

  it("does not reply when the project or the platform kill switch is off", async () => {
    const sent = captureTelegram();
    const { project, channel } = await makeProject();
    await sql`UPDATE projects SET ai_enabled = false WHERE id = ${project.id}`;
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(11, "Hello"));
    await drain();
    expect(sent).toHaveLength(0);
    await sql`UPDATE projects SET ai_enabled = true WHERE id = ${project.id}`;
    process.env.AI_KILL_SWITCH = "1";
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(11, "Hello again"));
    await drain();
    expect(sent).toHaveLength(0);
    process.env.AI_KILL_SWITCH = "0";
  });
});
