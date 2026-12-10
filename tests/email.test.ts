import { simpleParser } from "mailparser";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { mailPreset } from "@/lib/email-presets";
import { encrypt } from "@/server/crypto";
import { closeSql, sql } from "@/server/db";
import { assertMailHost, processInboundMail, setEmailOverride } from "@/server/channels/email";
import { isAutomatedMail, replySubject, stripQuotedReply } from "@/server/channels/email-parse";
import type { ChannelRow } from "@/server/channels/types";
import { scheduleFollowups } from "@/server/engine/followups";
import { drain, makeProject, resetDb } from "./helpers";

afterAll(closeSql);

const OWN = "info@barber.test";

async function emailChannel(projectId: string) {
  const creds = { address: OWN, user: OWN, pass: "secret", imapHost: "imap.barber.test", imapPort: 993, smtpHost: "smtp.barber.test", smtpPort: 465 };
  const [c] = await sql`INSERT INTO channels (project_id, type, credentials_enc, external_id, external_name)
    VALUES (${projectId}, 'email', ${encrypt(JSON.stringify(creds))}, ${OWN}, ${OWN}) RETURNING *`;
  return c as unknown as ChannelRow;
}

function raw(opts: { from?: string; subject?: string; body: string; id?: string; extra?: string[] }) {
  return [
    `From: ${opts.from ?? "Aigerim Sarsen <aigerim@mail.test>"}`,
    `To: ${OWN}`,
    `Subject: ${opts.subject ?? "Price question"}`,
    `Message-ID: <${opts.id ?? "m1@mail.test"}>`,
    "Date: Thu, 10 Dec 2026 10:00:00 +0000",
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="utf-8"',
    ...(opts.extra ?? []),
    "",
    opts.body,
  ].join("\r\n");
}

function captureSmtp() {
  const sent: Record<string, unknown>[] = [];
  setEmailOverride({
    smtp: () => ({
      async sendMail(o) {
        sent.push(o);
        return { messageId: `<out${sent.length}@barber.test>` };
      },
      async verify() {},
    }),
  });
  return sent;
}

describe("email helpers", () => {
  it("keeps only the new text of a reply", () => {
    expect(stripQuotedReply("Thanks, 5pm works!\n\nOn Mon, 1 Dec 2026 at 10:00, Barber <info@barber.test> wrote:\n> Hello\n> Price is 3000")).toBe("Thanks, 5pm works!");
    expect(stripQuotedReply("Хорошо, спасибо\n\n10 дек. 2026 г. в 10:00, Барбершоп <info@barber.test> написал(а):\n> Здравствуйте")).toBe("Хорошо, спасибо");
    expect(stripQuotedReply("Question here\n-- \nAigerim\nCEO")).toBe("Question here");
    expect(stripQuotedReply("> only a quote")).toBe("> only a quote"); // never returns an empty message
    expect(stripQuotedReply("Line one\nLine two")).toBe("Line one\nLine two");
  });

  it("recognises machine mail that must never get a reply", () => {
    const h = (o: Record<string, string>) => ({ get: (n: string) => o[n.toLowerCase()] });
    expect(isAutomatedMail(h({}), "aigerim@mail.test", OWN)).toBe(false);
    expect(isAutomatedMail(h({ "auto-submitted": "auto-replied" }), "a@b.test", OWN)).toBe(true);
    expect(isAutomatedMail(h({ "auto-submitted": "no" }), "a@b.test", OWN)).toBe(false);
    expect(isAutomatedMail(h({ precedence: "bulk" }), "a@b.test", OWN)).toBe(true);
    expect(isAutomatedMail(h({ "list-unsubscribe": "<mailto:x@y.z>" }), "a@b.test", OWN)).toBe(true);
    expect(isAutomatedMail(h({}), "no-reply@shop.test", OWN)).toBe(true);
    expect(isAutomatedMail(h({}), "MAILER-DAEMON@mail.test", OWN)).toBe(true);
    expect(isAutomatedMail(h({}), OWN, OWN)).toBe(true); // our own address: never talk to ourselves
  });

  it("builds subjects and provider presets", () => {
    expect(replySubject("Price question")).toBe("Re: Price question");
    expect(replySubject("Re: Price question")).toBe("Re: Price question");
    expect(mailPreset("x@gmail.com")?.imapHost).toBe("imap.gmail.com");
    expect(mailPreset("x@yandex.ru")?.smtpHost).toBe("smtp.yandex.com");
    expect(mailPreset("x@own-domain.kz")).toBeNull();
  });

  it("refuses odd ports and (in production) private addresses", async () => {
    await expect(assertMailHost("mail.example.com", 22)).rejects.toMatchObject({ code: "email_host_not_allowed" });
    await expect(assertMailHost("bad host!", 993)).rejects.toMatchObject({ code: "email_host_not_allowed" });
    const prev = process.env.NODE_ENV;
    (process.env as Record<string, string>).NODE_ENV = "production";
    try {
      await expect(assertMailHost("127.0.0.1", 993)).rejects.toMatchObject({ code: "email_host_not_allowed" });
      await expect(assertMailHost("10.0.0.5", 587)).rejects.toMatchObject({ code: "email_host_not_allowed" });
    } finally {
      (process.env as Record<string, string>).NODE_ENV = prev!;
    }
  });
});

describe("email channel", () => {
  beforeEach(async () => {
    await resetDb();
    setEmailOverride(null);
  });

  it("answers a customer email in the same thread, once, without being asked twice", async () => {
    const sent = captureSmtp();
    const { project } = await makeProject({ prices: [["Стрижка бороды", "3 000 ₸"]] });
    const ch = await emailChannel(project.id);

    const mail = await simpleParser(raw({ subject: "Цены", body: "Здравствуйте! Сколько стоит стрижка бороды?" }));
    expect(await processInboundMail(ch, mail, 11)).toBe("queued");
    // the same message fetched again (e.g. after a restart) is not processed twice
    expect(await processInboundMail(ch, mail, 11)).toBe("duplicate");
    await drain();

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "aigerim@mail.test", subject: "Re: Цены", inReplyTo: "<m1@mail.test>" });
    expect(String(sent[0].text)).toContain("3 000 ₸");
    expect((sent[0].from as { address: string }).address).toBe(OWN);
    expect((sent[0].headers as Record<string, string>)["Auto-Submitted"]).toBe("auto-replied");

    // The customer replies in the thread, quoting our answer: only the new text counts, and the lead is captured
    const reply = await simpleParser(raw({ subject: "Re: Цены", id: "m2@mail.test", extra: ["In-Reply-To: <out1@barber.test>"], body: "Меня зовут Айгерим, +7 701 234 56 78\r\n\r\nOn Thu, 10 Dec 2026 at 10:05, Barber <info@barber.test> wrote:\r\n> Стрижка бороды стоит 3 000 ₸" }));
    expect(await processInboundMail(ch, reply, 12)).toBe("queued");
    await drain();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ subject: "Re: Цены" });
    const leads = await sql`SELECT name, phone FROM leads WHERE project_id = ${project.id}`;
    expect(leads).toHaveLength(1);
    expect(leads[0].phone).toBe("+77012345678");
    const [conv] = await sql`SELECT channel FROM conversations WHERE project_id = ${project.id}`;
    expect(conv.channel).toBe("email");
    const msgs = await sql`SELECT content FROM messages WHERE project_id = ${project.id} AND direction = 'in' ORDER BY created_at`;
    expect(msgs[1].content).not.toContain("wrote:");
  });

  it("ignores newsletters, bounces, auto-replies and its own mail", async () => {
    const sent = captureSmtp();
    const { project } = await makeProject();
    const ch = await emailChannel(project.id);
    const cases = [
      raw({ from: "News <news@shop.test>", body: "Sale!", id: "a1@x", extra: ["List-Unsubscribe: <mailto:u@shop.test>"] }),
      raw({ from: "Out of office <bob@x.test>", body: "I am away", id: "a2@x", extra: ["Auto-Submitted: auto-replied"] }),
      raw({ from: "Mail Delivery <mailer-daemon@x.test>", body: "bounce", id: "a3@x" }),
      raw({ from: OWN, body: "loop", id: "a4@x" }),
    ];
    for (const [i, c] of cases.entries()) expect(await processInboundMail(ch, await simpleParser(c), 20 + i)).toBe("ignored");
    await drain();
    expect(sent).toHaveLength(0);
    expect(await sql`SELECT 1 FROM conversations WHERE project_id = ${project.id}`).toHaveLength(0);
  });

  it("never schedules reminder emails", async () => {
    captureSmtp();
    const { project } = await makeProject();
    await sql`UPDATE projects SET followups = '{"enabled":true,"delays_minutes":[60,1440]}'::jsonb WHERE id = ${project.id}`;
    const ch = await emailChannel(project.id);
    await processInboundMail(ch, await simpleParser(raw({ body: "Hello, do you work on Sunday?" })), 30);
    const [conv] = await sql`SELECT id FROM conversations WHERE project_id = ${project.id}`;
    await scheduleFollowups(project.id, conv.id, 0);
    expect(await sql`SELECT 1 FROM followup_jobs WHERE conversation_id = ${conv.id}`).toHaveLength(0);
  });

  it("caps how many conversations one sender can start per day", async () => {
    captureSmtp();
    const { project } = await makeProject();
    const ch = await emailChannel(project.id);
    let limited = 0;
    for (let i = 0; i < 33; i++) {
      const r = await processInboundMail(ch, await simpleParser(raw({ body: `question ${i}`, id: `s${i}@x` })), 100 + i);
      if (r === "rate_limited") limited++;
    }
    expect(limited).toBeGreaterThan(0);
  });
});
