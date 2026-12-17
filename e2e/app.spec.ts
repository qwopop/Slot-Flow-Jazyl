import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { seed } from "./helpers";

test.describe("public site", () => {
  for (const lang of ["en", "ru", "kk"]) {
    test(`landing page renders in ${lang} without console errors`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      const res = await page.goto(`/${lang}`);
      expect(res?.status()).toBe(200);
      await expect(page.locator("h1").first()).toBeVisible();
      await expect(page).toHaveTitle(/SlotFlow/);
      expect(errors).toEqual([]);
    });
  }

  test("the landing view is recorded with the UTM parameters of the visit (#39)", async ({ page }) => {
    const beacon = page.waitForRequest((r) => r.url().endsWith("/api/events") && r.method() === "POST");
    await page.goto("/en?utm_source=instagram&utm_medium=cpc&utm_campaign=launch");
    const body = (await beacon).postDataJSON();
    expect(body).toMatchObject({ event: "landing_view", utm: { source: "instagram", medium: "cpc", campaign: "launch" } });
    expect(body.visitorId).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
  });

  test("a click on a paid plan records intent and the pilot form stores a contact, with no payment (#38)", async ({ page }) => {
    await page.goto("/en#plans");
    const click = page.waitForRequest((r) => r.url().endsWith("/api/events") && r.postDataJSON()?.event === "pricing_click");
    await page.locator('button[data-plan="pro"]').click();
    expect((await click).postDataJSON()).toMatchObject({ event: "pricing_click", plan: "pro" });
    // #106: the form is not beside the button on a phone, so focus must follow the click and the choice must be exposed
    await expect(page.locator("#pilot-contact")).toBeFocused();
    await expect(page.locator('button[data-plan="pro"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('button[data-plan="business"]')).toHaveAttribute("aria-pressed", "false");
    await page.getByLabel("Email, phone or Telegram").fill("e2e@example.kz");
    await page.locator("#plans").getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Thank you! We will contact you soon.")).toBeVisible();
  });

  for (const lang of ["en", "ru", "kk"]) {
    test(`the admin-link card on My bots has a round link icon next to the paste field in ${lang} (#130)`, async ({ page }) => {
      await page.goto(`/${lang}/my-bots`);
      const icon = page.locator("[data-link-icon]");
      await expect(icon).toBeVisible();
      await expect(icon).toHaveAttribute("aria-hidden", "true");
      const box = await icon.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(56);
      expect(Math.round(box!.width)).toBe(Math.round(box!.height)); // round: a square box with full rounding
      expect(await icon.evaluate((el) => getComputedStyle(el).borderRadius)).not.toBe("0px");
      // the icon sits to the left of the field, in the same card, and the field still works
      const field = page.locator("#paste");
      const f = await field.boundingBox();
      expect(box!.x + box!.width).toBeLessThanOrEqual(f!.x);
      await field.fill("https://example.com/en/bot/abc");
      await expect(field).toHaveValue("https://example.com/en/bot/abc");
    });
  }

  test("an FAQ answer slides open and shut instead of jumping (#132)", async ({ page }) => {
    await page.goto("/en");
    const item = page.locator("#faq details").nth(12);
    const body = item.locator("[data-faq-body]");
    const animations = () => body.evaluate((el) => el.getAnimations().length);
    await expect(item).not.toHaveAttribute("open", "");

    await item.locator("summary").click();
    await expect(item).toHaveAttribute("open", ""); // opens at once so the content can grow
    expect(await animations()).toBeGreaterThan(0); // ... and is animated, not shown in one frame
    await expect.poll(animations).toBe(0);
    expect((await body.boundingBox())!.height).toBeGreaterThan(20); // fully open afterwards
    await expect(item.locator("summary [aria-hidden]").last()).toHaveClass(/rotate-45/);

    await item.locator("summary").click();
    await expect(item.locator("summary [aria-hidden]").last()).not.toHaveClass(/rotate-45/); // the plus turns with the click
    await expect(item).toHaveAttribute("open", ""); // still open while it slides shut
    expect(await animations()).toBeGreaterThan(0);
    await expect(item).not.toHaveAttribute("open", ""); // closed when the animation ends
  });

  test("the FAQ slide is evenly eased: no 60 Hz frame moves more than 12% of the distance (#134)", async ({ page }) => {
    await page.goto("/en");
    const item = page.locator("#faq details").nth(11);
    await item.scrollIntoViewIfNeeded();
    // record the answer's height and the time on every animation frame while it opens, then while it closes
    const run = () =>
      item.evaluate(
        (node) =>
          new Promise<[number, number][]>((resolve) => {
            const d = node as HTMLDetailsElement;
            const el = d.querySelector("[data-faq-body]") as HTMLElement;
            const samples: [number, number][] = [];
            (d.querySelector("summary") as HTMLElement).click();
            const tick = (t: number) => {
              samples.push([t, d.open ? el.getBoundingClientRect().height : 0]); // a closed answer keeps its hidden layout size, but shows nothing
              if (el.getAnimations().length > 0) requestAnimationFrame(tick);
              else resolve(samples);
            };
            requestAnimationFrame(tick);
          }),
      );
    for (const direction of ["opening", "closing"]) {
      const samples = await run();
      const heights = samples.map((x) => x[1]);
      const total = Math.max(...heights) - Math.min(...heights);
      expect(total, direction).toBeGreaterThan(20);
      // the biggest move per 60 Hz frame (16.7 ms), so a slow CI machine that drops frames does not fail the test
      let worst = 0;
      for (let k = 1; k < samples.length; k++) {
        const dt = samples[k][0] - samples[k - 1][0];
        if (dt < 8) continue;
        worst = Math.max(worst, (Math.abs(samples[k][1] - samples[k - 1][1]) / total) * (16.7 / dt));
      }
      expect(worst, `${direction}: biggest move in one 60 Hz frame`).toBeLessThan(0.12);
      expect(samples[samples.length - 1][0] - samples[0][0], `${direction}: duration in ms`).toBeGreaterThan(300); // long enough to read as a slide
    }
  });

  test("the FAQ opens and closes instantly for people who prefer reduced motion, and quick clicks never get stuck (#132)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/en");
    const item = page.locator("#faq details").nth(13);
    await item.locator("summary").click();
    await expect(item).toHaveAttribute("open", "");
    expect(await item.locator("[data-faq-body]").evaluate((el) => el.getAnimations().length)).toBe(0);
    await item.locator("summary").click();
    await expect(item).not.toHaveAttribute("open", "");

    // many quick clicks (an odd number): the answer ends open, fully visible, with no animation left over
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const other = page.locator("#faq details").nth(2);
    for (let i = 0; i < 5; i++) await other.locator("summary").click({ delay: 10 });
    await expect(other).toHaveAttribute("open", "");
    await expect.poll(() => other.locator("[data-faq-body]").evaluate((el) => el.getAnimations().length)).toBe(0);
    const h = (await other.locator("[data-faq-body]").boundingBox())!.height;
    expect(h).toBeGreaterThan(20);
    expect(await other.locator("[data-faq-body]").evaluate((el) => (el as HTMLElement).style.height)).toBe(""); // no frozen inline height
  });

  for (const lang of ["en", "ru", "kk"]) {
    test(`every FAQ question has a decorative round icon in ${lang} (#126)`, async ({ page }) => {
      await page.goto(`/${lang}`);
      const items = page.locator("#faq details");
      await expect(items).toHaveCount(14);
      await expect(page.locator("#faq details summary [data-faq-icon]")).toHaveCount(14);
      // decorative: hidden from assistive technology; the question text stays the accessible name
      await expect(page.locator("#faq details summary [data-faq-icon]").first()).toHaveAttribute("aria-hidden", "true");
      // the last two questions are the ones in the reference design: several businesses, then support
      await expect(items.nth(12).locator("[data-faq-icon]")).toHaveAttribute("data-faq-icon", "chat");
      await expect(items.nth(13).locator("[data-faq-icon]")).toHaveAttribute("data-faq-icon", "headset");
    });
  }

  for (const [lang, title] of [["en", "Have a question?"], ["ru", "Есть вопрос?"], ["kk", "Сұрағыңыз бар ма?"]] as const) {
    test(`the contact card and the footer link to the team's WhatsApp, Telegram, Instagram and phone in ${lang} (#124)`, async ({ page }) => {
      await page.goto(`/${lang}`);
      const card = page.locator("#contact");
      await expect(card.getByRole("heading", { name: new RegExp(title.replace("?", "\\?")) })).toBeVisible();
      await expect(card.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", "https://wa.me/77029911959");
      await expect(card.getByRole("link", { name: /Telegram/ })).toHaveAttribute("href", "https://t.me/poipoirut");
      await expect(card.getByRole("link", { name: /Instagram/ })).toHaveAttribute("href", "https://instagram.com/aruxqau");
      await expect(card.getByRole("link", { name: "+7 702 991 1959" })).toHaveAttribute("href", "tel:+77029911959");
      // #128: the real brand logos, not generic line icons
      await expect(card.getByRole("link", { name: /WhatsApp/ }).locator('svg[data-brand="whatsapp"]')).toHaveCount(1);
      await expect(card.getByRole("link", { name: /Instagram/ }).locator('svg[data-brand="instagram"]')).toHaveCount(1);
      const telegram = card.getByRole("link", { name: /Telegram/ }).locator('svg[data-brand="telegram"]');
      await expect(telegram).toHaveCount(1);
      await expect(telegram).toHaveAttribute("aria-hidden", "true");
      expect(await telegram.evaluate((el) => getComputedStyle(el).fill)).toBe("rgb(38, 165, 228)");
      for (const name of [/WhatsApp/, /Telegram/, /Instagram/]) {
        await expect(card.getByRole("link", { name })).toHaveAttribute("target", "_blank");
        await expect(card.getByRole("link", { name })).toHaveAttribute("rel", /noopener/);
      }
      const footer = page.locator("footer");
      await expect(footer.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", "https://wa.me/77029911959");
      await expect(footer.getByRole("link", { name: "Telegram" })).toHaveAttribute("href", "https://t.me/poipoirut");
      await expect(footer.getByRole("link", { name: "Instagram" })).toHaveAttribute("href", "https://instagram.com/aruxqau");
      await expect(footer.getByRole("link", { name: "+7 702 991 1959" })).toHaveAttribute("href", "tel:+77029911959");
    });
  }

  for (const [lang, label] of [["en", "Back to top"], ["kk", "Жоғарыға оралу"], ["ru", "Наверх"]] as const) {
    test(`the footer "back to top" link scrolls the landing page to the top in ${lang} (#294)`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/${lang}`);
      const link = page.locator("footer").getByRole("link", { name: label, exact: true });
      await link.scrollIntoViewIfNeeded();
      await expect(link).toBeVisible();
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      await link.click();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    });
  }

  test("health endpoint answers", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBe(true);
  });

  test("unknown page gives a 404 page, not a crash", async ({ page }) => {
    const res = await page.goto("/en/this-page-does-not-exist");
    expect(res?.status()).toBe(404);
  });
});

test.describe("website chat widget", () => {
  test("a visitor asks a price and gets a grounded reply from the worker", async ({ page }) => {
    await page.goto(`/widget/${seed.widgetKey}`);
    const input = page.locator("#w-msg");
    await expect(input).toBeVisible();
    await input.fill("How much is teeth cleaning?");
    await input.press("Enter");
    await expect(page.getByText("How much is teeth cleaning?")).toBeVisible();
    // The reply is generated by the worker process, not in the page: this proves web -> queue -> worker -> web.
    await expect(page.getByText(/25[\s ,]?000/)).toBeVisible({ timeout: 20_000 });
  });

  test("the widget links back to SlotFlow with UTM parameters (#40)", async ({ page }) => {
    await page.goto(`/widget/${seed.widgetKey}`);
    const href = await page.getByRole("link", { name: "Made with SlotFlow" }).getAttribute("href");
    const url = new URL(href!, "http://localhost:3100");
    expect(url.searchParams.get("utm_source")).toBe("widget");
    expect(url.searchParams.get("utm_medium")).toBe("referral");
    expect(url.searchParams.get("utm_campaign")).toBe(seed.widgetKey);
  });

  test("an unknown widget key is a 404", async ({ page }) => {
    const res = await page.goto("/widget/does-not-exist-key");
    expect(res?.status()).toBe(404);
  });
});

test.describe("loading indicator (#116)", () => {
  test("creating a bot shows the turning logo while the bot is generated", async ({ page }) => {
    await page.route("**/api/projects", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await new Promise((r) => setTimeout(r, 1500));
      await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "error" }) });
    });
    await page.goto("/en/create");
    await page.getByRole("button", { name: "Prefer a form? Fill it in manually" }).click();
    await page.locator("#desc").fill("A small barbershop in Almaty, haircuts and beard trims");
    await page.getByRole("button", { name: "Create bot", exact: true }).click();
    await expect(page.getByRole("status").locator(".sf-coin img")).toBeVisible();
  });

  test("navigating to another page shows the turning logo until it arrives, and unknown pages are still a real 404", async ({ page }) => {
    await page.goto("/en");
    await page.waitForTimeout(2500); // let the prefetch of the link finish, as it would long before a real click
    await page.route(/\/en\/create\?.*_rsc=/, async (route) => {
      await new Promise((r) => setTimeout(r, 2500));
      await route.continue();
    });
    await page.locator('a[href="/en/create"]').first().click();
    await expect(page.locator(".sf-coin img")).toBeVisible();
    await expect(page).toHaveURL(/\/en\/create$/);
    expect((await page.goto("/en/no-such-page"))?.status()).toBe(404);
  });

  test("the status page shows the turning logo until the checks answer", async ({ page }) => {
    await page.route("**/api/health", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.goto("/en/status");
    await expect(page.locator(".sf-coin img")).toBeVisible();
    await expect(page.locator(".sf-coin")).toHaveCount(0, { timeout: 10_000 });
  });
});

test.describe("owner dashboard", () => {
  test("opens by the secret link and shows the business and the visitor's conversation", async ({ page }) => {
    // The widget test above created a conversation; make sure one exists even if run alone.
    await page.goto(`/widget/${seed.widgetKey}`);
    await page.locator("#w-msg").fill("Hello, what do you offer?");
    await page.locator("#w-msg").press("Enter");
    await expect(page.getByText("Hello, what do you offer?")).toBeVisible();

    await page.goto(`/en/bot/${seed.token}`);
    await expect(page.getByText("E2E Dental").first()).toBeVisible({ timeout: 15_000 });
  });

  test("the logo spins while the bot loads, then the business replaces it (#114)", async ({ page }) => {
    await page.route("**/api/admin/project", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.goto(`/en/bot/${seed.token}`);
    const loader = page.getByRole("status").filter({ hasText: "Loading your bot" });
    await expect(loader).toBeVisible();
    await expect(loader.locator(".sf-coin img")).toBeVisible();
    await expect(page.getByText("E2E Dental").first()).toBeVisible({ timeout: 15_000 });
    await expect(loader).toHaveCount(0);
  });

  test("analytics shows the night tile with the bot-answered night conversations (#270)", async ({ page }) => {
    await page.goto(`/en/bot/${seed.token}#analytics`);
    const tiles = page.getByTestId("analytics-tile");
    await expect(tiles).toHaveCount(11, { timeout: 15_000 });
    const night = tiles.filter({ hasText: "Night messages (20:00–09:00)" });
    // The seed has one answered night conversation; the widget test may add another depending on the hour it runs.
    await expect(night).toContainText(/Conversations answered by the bot: [1-9]\d* of [1-9]\d* \(\d+%\)/);
  });

  test("analytics tiles show their help text on keyboard focus and bot reply time tiles (#280, #281)", async ({ page }) => {
    await page.goto(`/en/bot/${seed.token}#analytics`);
    const tiles = page.getByTestId("analytics-tile");
    await expect(tiles).toHaveCount(11, { timeout: 15_000 });
    const p90 = tiles.filter({ hasText: "Bot reply time, 90th percentile" });
    await expect(p90).toHaveAttribute("title", /9 in 10 customer messages/);
    const caption = p90.getByText(/9 in 10 customer messages/);
    await expect(caption).toBeHidden();
    await p90.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(caption).toBeVisible();
  });

  test("bot settings: edits are kept after a reload, and unsaved edits are flagged instead of silently lost", async ({ page }) => {
    await page.goto(`/en/bot/${seed.token}#settings`);
    const model = page.locator("#s-model");
    const night = page.locator("#s-night");
    await expect(model).toBeVisible({ timeout: 15_000 });
    const bar = page.getByTestId("unsaved-bar");
    await expect(bar).toHaveCount(0);

    await model.selectOption("gemini-3.5-flash-lite");
    await night.fill("At night we reply at 9:00");
    await expect(bar).toBeVisible();
    // The Save at the bottom of the page belongs to the FAQ: it must not hide that the model and night text are unsaved.
    await page.getByRole("button", { name: "Save", exact: true }).last().click();
    await expect(page.getByText("✓ Saved")).toBeVisible();
    await expect(bar).toBeVisible();

    await bar.getByRole("button", { name: "Save all" }).click();
    await expect(bar).toHaveCount(0);
    await page.reload();
    await expect(model).toHaveValue("gemini-3.5-flash-lite", { timeout: 15_000 });
    await expect(night).toHaveValue("At night we reply at 9:00");

    // The General panel saves on its own button, right under the model; this also restores the seed for later tests.
    await model.selectOption("gpt-4.1-mini");
    await night.fill("");
    await page.locator("section", { has: page.getByRole("heading", { name: "General" }) }).getByRole("button", { name: "Save", exact: true }).click();
    await expect(bar).toHaveCount(0);
    await page.reload();
    await expect(model).toHaveValue("gpt-4.1-mini", { timeout: 15_000 });
    await expect(night).toHaveValue("");

    // Leaving with an unsaved edit asks first.
    await model.selectOption("gemini-3.5-flash");
    const dialog = page.waitForEvent("dialog");
    await page.close({ runBeforeUnload: true });
    const d = await dialog;
    expect(d.type()).toBe("beforeunload");
    await d.accept();
  });

  test("a malformed token is a 404 and a wrong but well-formed token does not leak anything", async ({ page }) => {
    expect((await page.goto("/en/bot/short"))?.status()).toBe(404);
    await page.goto(`/en/bot/${"a".repeat(48)}`);
    await expect(page.getByText("E2E Dental")).toHaveCount(0);
  });
});

test.describe("MCP connector OAuth (#357)", () => {
  test("a connector discovers OAuth, registers, the owner approves a saved bot, and the token lists the MCP tools", async ({ page, request }) => {
    const unauth = await request.post("/api/mcp", { data: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
    expect(unauth.status()).toBe(401);
    const challenge = unauth.headers()["www-authenticate"];
    expect(challenge).toContain("resource_metadata=");
    const resourceUrl = new URL(challenge.match(/resource_metadata="([^"]+)"/)![1]);
    const resource = await (await request.get(resourceUrl.pathname)).json();
    const meta = await (await request.get("/.well-known/oauth-authorization-server")).json();
    expect(resource.authorization_servers).toEqual([meta.issuer]);

    const redirectUri = "https://connector.example/callback";
    const client = await (await request.post(new URL(meta.registration_endpoint).pathname, { data: { client_name: "ChatGPT", redirect_uris: [redirectUri] } })).json();
    const verifier = randomBytes(32).toString("base64url");
    const challengeB64 = createHash("sha256").update(verifier).digest("base64url");

    // The owner has the bot saved in this browser, as after creating it.
    await page.goto("/en/my-bots");
    await page.evaluate((token) => localStorage.setItem("sf_bots", JSON.stringify([{ token, name: "E2E Dental", createdAt: new Date().toISOString() }])), seed.token);
    let landed = "";
    await page.route("https://connector.example/**", async (route) => {
      landed = route.request().url();
      await route.fulfill({ body: "ok" });
    });
    const q = new URLSearchParams({ client_id: client.client_id, redirect_uri: redirectUri, response_type: "code", code_challenge: challengeB64, code_challenge_method: "S256", state: "s1", resource: resource.resource });
    await page.goto(`${new URL(meta.authorization_endpoint).pathname}?${q}`);
    await expect(page.getByRole("heading", { name: "Connect ChatGPT to your bot" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Allow" })).toBeDisabled();
    await page.getByLabel("E2E Dental").check();
    await page.getByRole("button", { name: "Allow" }).click();
    await expect.poll(() => landed).toContain("code=");
    const back = new URL(landed);
    expect(back.searchParams.get("state")).toBe("s1");

    const tokens = await (await request.post(new URL(meta.token_endpoint).pathname, { form: { grant_type: "authorization_code", code: back.searchParams.get("code")!, code_verifier: verifier, redirect_uri: redirectUri, client_id: client.client_id } })).json();
    const tools = await request.post("/api/mcp", { headers: { authorization: `Bearer ${tokens.access_token}` }, data: { jsonrpc: "2.0", id: 2, method: "tools/list" } });
    expect(tools.status()).toBe(200);
    expect((await tools.json()).result.tools.map((t: { name: string }) => t.name)).toContain("get_settings");
    // The same token does not open the dashboard API.
    expect((await request.get("/api/admin/project", { headers: { authorization: `Bearer ${tokens.access_token}` } })).status()).toBe(401);
  });
});
