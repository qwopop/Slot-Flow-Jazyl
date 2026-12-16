import { execFileSync } from "node:child_process";

/** Seeds the dedicated E2E database (a separate tsx process: the Playwright loader cannot load the database driver). */
export default function globalSetup() {
  execFileSync("npx", ["tsx", "--tsconfig", "tsconfig.json", "e2e/seed.mts"], {
    stdio: "inherit",
    // On Windows npx is npx.cmd, which cannot be spawned without a shell (same as scripts/e2e-gate.mts).
    shell: process.platform === "win32",
    env: {
      ...process.env,
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/slotflow_e2e",
      ENCRYPTION_KEY: "0000000000000000000000000000000000000000000000000000000000000000",
    },
  });
}
