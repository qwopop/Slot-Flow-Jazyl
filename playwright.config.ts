import { defineConfig } from "@playwright/test";

/**
 * Browser end-to-end tests: a production build of the web app plus the real worker, a dedicated database and the offline
 * mock model (no network, no cost). Run: npm run e2e (needs Postgres, see docs/infra/E2E.md).
 */
const PORT = 3100;
const env = {
  ...process.env,
  DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/slotflow_e2e",
  ENCRYPTION_KEY: "0000000000000000000000000000000000000000000000000000000000000000",
  LLM_PROVIDER: "mock",
  APP_URL: `http://localhost:${PORT}`,
  PORT: String(PORT),
} as Record<string, string>;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    screenshot: process.env.E2E_EVIDENCE ? "on" : "off",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH, args: ["--no-sandbox"] } : { args: ["--no-sandbox"] },
  },
  webServer: [
    { command: `npx next start -p ${PORT}`, url: `http://localhost:${PORT}/api/health`, env, reuseExistingServer: !process.env.CI, timeout: 120_000 },
    { command: "npm run worker", env, reuseExistingServer: false, timeout: 60_000, wait: { stdout: /./ } },
  ],
});
