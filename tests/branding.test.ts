import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { closeSql, sql } from "@/server/db";
import { enableWebChannel, widgetPublicConfig } from "@/server/channels/web";
import { createProjectFromRequest } from "@/server/create-project";
import { isValidPilotCode } from "@/server/branding";
import CreatePage, { generateMetadata as createMeta } from "@/app/[lang]/create/page";
import BotPage, { generateMetadata as botMeta } from "@/app/[lang]/bot/[token]/page";
import { createElement } from "react";
import { WidgetChat, type WidgetConfig } from "@/components/widget/WidgetChat";
import { getDict } from "@/i18n";
import { makeProject, resetDb } from "./helpers";

vi.mock("@/server/captcha", () => ({ verifyCaptcha: async () => true }));
afterAll(closeSql);

const CODE = "agency-pilot-7f3k9q";
const HIDE = "[data-site-chrome]{display:none!important}";

async function createPage(search: Record<string, string>) {
  const el = await CreatePage({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve(search) } as never);
  return renderToStaticMarkup(el as ReactElement);
}
async function botPage(token: string) {
  const el = await BotPage({ params: Promise.resolve({ lang: "en", token }) } as never);
  return renderToStaticMarkup(el as ReactElement);
}
const create = (agencyCode?: string) =>
  createProjectFromRequest({ description: "Barbershop in Karaganda", locale: "en", captcha: "x", agencyCode }, "10.0.0.7");

describe("agency white-label (#216)", () => {
  beforeEach(async () => {
    await resetDb();
    process.env.AGENCY_PILOT_CODES = `short, ${CODE} ,other-code-123`;
  });
  afterEach(() => {
    delete process.env.AGENCY_PILOT_CODES;
  });

  it("accepts only team-issued codes of at least 8 characters", () => {
    expect(isValidPilotCode(CODE)).toBe(true);
    expect(isValidPilotCode("other-code-123")).toBe(true);
    expect(isValidPilotCode("short")).toBe(false); // configured but too short to be a code
    expect(isValidPilotCode(CODE + "x")).toBe(false);
    expect(isValidPilotCode("")).toBe(false);
    expect(isValidPilotCode(undefined)).toBe(false);
    expect(isValidPilotCode(["agency-pilot-7f3k9q"])).toBe(false); // ?agency=a&agency=b arrives as an array
    delete process.env.AGENCY_PILOT_CODES;
    expect(isValidPilotCode(CODE)).toBe(false); // no codes configured: white-label is off
  });

  it("creates a bot without SlotFlow branding only from a valid agency link", async () => {
    const agency = await create(CODE);
    const plain = await create(undefined);
    const guessed = await create("agency-pilot-guess");
    const flags = await sql`SELECT id, hide_branding FROM projects`;
    const hidden = (id: string) => flags.find((r) => r.id === id)?.hide_branding;
    expect(hidden(agency.project.id)).toBe(true);
    expect(hidden(plain.project.id)).toBe(false);
    expect(hidden(guessed.project.id)).toBe(false); // editing the URL gives no free white-label
    const [log] = await sql`SELECT details FROM audit_log WHERE project_id = ${agency.project.id} AND action = 'project.created'`;
    expect(log.details).toEqual({ agency_white_label: true });
  });

  it("hides the site header and footer on the creation page for a valid code only", async () => {
    const agency = await createPage({ agency: CODE });
    expect(agency).toContain(HIDE);
    expect(agency).not.toContain(">SlotFlow<"); // the creation chat is not labelled SlotFlow
    expect(await createPage({})).not.toContain(HIDE);
    expect(await createPage({ agency: "not-a-pilot-code" })).not.toContain(HIDE);
    expect(await createPage({})).toContain(">SlotFlow<");

    const meta = await createMeta({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve({ agency: CODE }) } as never);
    expect(JSON.stringify(meta.title)).not.toContain("SlotFlow");
    expect(meta.robots).toMatchObject({ index: false });
    const normal = await createMeta({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve({}) } as never);
    expect(JSON.stringify(normal.title)).toContain("SlotFlow");
  });

  it("hides SlotFlow on the dashboard and widget of a white-label bot", async () => {
    const { project, token } = await makeProject();
    const ch = await enableWebChannel(project.id);
    expect(await botPage(token)).not.toContain(HIDE);
    expect((await widgetPublicConfig(ch.public_key)).branding).toBe(true);
    expect((await botMeta({ params: Promise.resolve({ lang: "en", token }) } as never)).title).toBe("SlotFlow");

    await sql`UPDATE projects SET hide_branding = true WHERE id = ${project.id}`;
    expect(await botPage(token)).toContain(HIDE);
    expect((await widgetPublicConfig(ch.public_key)).branding).toBe(false);
    expect((await botMeta({ params: Promise.resolve({ lang: "en", token }) } as never)).title).toEqual({ absolute: "Smile Dental" });
  });

  it("renders the widget without \"Made with SlotFlow\" when branding is off", () => {
    const base: WidgetConfig = { title: "Smile Dental", greeting: null, color: "#0f7b63", position: "right", locale: "en", active: true };
    const html = (config: WidgetConfig) => renderToStaticMarkup(createElement(WidgetChat, { widgetKey: "k", initialConfig: config, strings: getDict("en").widget }));
    const made = getDict("en").widget.madeWith;
    expect(html(base)).toContain(made); // configs cached before this change have no `branding` field
    expect(html({ ...base, branding: true })).toContain(made);
    expect(html({ ...base, branding: false })).not.toContain(made);
  });

  it("keeps the normal page for an unknown admin token", async () => {
    expect(await botPage("x".repeat(48))).not.toContain(HIDE);
  });
});
