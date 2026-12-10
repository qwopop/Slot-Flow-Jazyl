process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || "postgres://postgres:postgres@localhost:5432/slotflow_test";
process.env.LLM_PROVIDER = "mock";
process.env.REPLY_PACING = "off";
process.env.DEBOUNCE_SECONDS = "0";
process.env.NOTIFY_BOT_TOKEN = "";
process.env.ENCRYPTION_KEY = "0".repeat(64);
process.env.APP_URL = "https://slotflow.test";
// External-API retries (src/server/resilience.ts) must not slow the suite down or leak circuit state between tests.
process.env.EXTERNAL_API_BACKOFF_MS = "1";
import { beforeEach } from "vitest";
import { resetBreakers } from "../src/server/resilience";
beforeEach(resetBreakers);
