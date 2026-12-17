/** Central, typed access to configuration. Never log values from here. */
function num(name: string, def: number): number {
  const v = process.env[name];
  if (v === undefined || v === "") return def;
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

/** LOAD_TEST_MODE (#37, src/server/load-test.ts) always uses the offline mock LLM: load tests never spend money. */
const loadTest = () => process.env.LOAD_TEST_MODE === "true" || process.env.LOAD_TEST_MODE === "1";

export const env = {
  get databaseUrl() {
    return process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5432/slotflow";
  },
  get appUrl() {
    return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  },
  /**
   * How Telegram messages reach the app. "webhook" needs a public HTTPS APP_URL. "polling" has the worker ask Telegram
   * for new messages, so it works on localhost. Default: polling unless APP_URL is public HTTPS.
   */
  get telegramMode(): "webhook" | "polling" {
    const m = process.env.TELEGRAM_MODE;
    if (m === "webhook" || m === "polling") return m;
    return /^https:\/\//i.test(this.appUrl) && !/^https:\/\/(localhost|127\.)/i.test(this.appUrl) ? "webhook" : "polling";
  },
  get encryptionKey() {
    return process.env.ENCRYPTION_KEY || "";
  },
  get llmProvider(): "openai" | "mock" {
    if (loadTest()) return "mock";
    const p = process.env.LLM_PROVIDER;
    if (p === "openai" || p === "mock") return p;
    return process.env.OPENAI_API_KEY ? "openai" : "mock";
  },
  get openaiKey() {
    return process.env.OPENAI_API_KEY || "";
  },
  get openaiBaseUrl() {
    // An OpenRouter key (sk-or-...) in OPENAI_API_KEY without OPENAI_BASE_URL used to be sent to api.openai.com, which
    // rejected every knowledge-base embedding with 401. OpenAI never issues sk-or- keys, so send it to OpenRouter.
    if (!process.env.OPENAI_BASE_URL && /^sk-or-/.test(process.env.OPENAI_API_KEY || "")) return this.openrouterBaseUrl;
    return (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  },
  /** LLM_PROVIDER=mock forces the offline provider even if keys are present (dev / tests). */
  get forceMock() {
    return process.env.LLM_PROVIDER === "mock" || loadTest();
  },
  get geminiKey() {
    return process.env.GEMINI_API_KEY || "";
  },
  get geminiBaseUrl() {
    return (process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai").replace(/\/$/, "");
  },
  get openrouterKey() {
    return process.env.OPENROUTER_API_KEY || "";
  },
  get openrouterBaseUrl() {
    return (process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/$/, "");
  },
  get groqKey() {
    return process.env.GROQ_API_KEY || "";
  },
  get groqBaseUrl() {
    return (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, "");
  },
  get defaultModel() {
    return process.env.DEFAULT_MODEL || "gpt-4.1-mini";
  },
  get embeddingModel() {
    return this.llmProvider === "mock" ? "mock-hash-1536" : process.env.EMBEDDING_MODEL || "text-embedding-3-small";
  },
  get transcribeModel() {
    return process.env.TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe";
  },
  get dailyQuota() {
    return num("DAILY_AI_REPLY_QUOTA", 200);
  },
  get maxBotsPerIpPerDay() {
    return num("MAX_BOTS_PER_IP_PER_DAY", 20);
  },
  get demoPerIpPerHour() {
    return num("DEMO_MESSAGES_PER_IP_PER_HOUR", 40);
  },
  /** Jobs the worker runs at once (#42). Most of a reply job is waiting on the LLM or on pacing, not CPU. */
  get workerConcurrency() {
    return Math.max(1, num("WORKER_CONCURRENCY", 8));
  },
  /** Team-issued pilot codes for agency white-label links (#216), comma-separated; codes shorter than 8 are ignored. */
  get agencyPilotCodes(): string[] {
    return (process.env.AGENCY_PILOT_CODES || "").split(",").map((c) => c.trim()).filter((c) => c.length >= 8);
  },
  get killSwitch() {
    return process.env.AI_KILL_SWITCH === "1" || process.env.AI_KILL_SWITCH === "true";
  },
  get notifyBotToken() {
    return process.env.NOTIFY_BOT_TOKEN || "";
  },
  get notifyBotUsername() {
    return (process.env.NOTIFY_BOT_USERNAME || "").replace(/^@/, "");
  },
  get notifyBotWebhookSecret() {
    return process.env.NOTIFY_BOT_WEBHOOK_SECRET || "";
  },
  get turnstileSecret() {
    return process.env.TURNSTILE_SECRET_KEY || "";
  },
  get pacing() {
    return process.env.REPLY_PACING !== "off";
  },
  get debounceSeconds() {
    return num("DEBOUNCE_SECONDS", 4);
  },
  /** How often the worker checks connected mailboxes (seconds). */
  get emailPollSeconds() {
    return Math.max(10, num("EMAIL_POLL_SECONDS", 30));
  },
  /** Allow mail servers on private addresses (local testing). Always allowed outside production. */
  get emailAllowPrivateHosts() {
    return process.env.EMAIL_ALLOW_PRIVATE_HOSTS === "1" || process.env.NODE_ENV !== "production";
  },
  /** Meta Graph API base URL, used for WhatsApp, Messenger and Instagram. Only change for testing. */
  get metaApiBase() {
    return (process.env.META_API_BASE || process.env.WHATSAPP_API_BASE || "https://graph.facebook.com/v21.0").replace(/\/+$/, "");
  },
  /** WhatsApp personal-number (QR) sessions: kill switch and how many sessions one worker may hold. */
  get whatsappQrEnabled() {
    return process.env.WHATSAPP_QR_ENABLED !== "0";
  },
  get whatsappQrMaxSessions() {
    return Math.max(1, num("WHATSAPP_QR_MAX_SESSIONS", 20));
  },
  /** Port of the worker's probe server (/live, /ready); 0 switches it off. */
  get workerHealthPort() {
    return num("WORKER_HEALTH_PORT", 8081);
  },
  /** The worker counts as stuck (liveness fails) when its main loop has not turned for this long. */
  get workerLivenessStaleMs() {
    return Math.max(10, num("WORKER_LIVENESS_STALE_SECONDS", 120)) * 1000;
  },
  /** Longest a graceful worker shutdown may take before the process exits anyway (Kubernetes waits 30 s by default). */
  get shutdownTimeoutMs() {
    return Math.max(1, num("SHUTDOWN_TIMEOUT_SECONDS", 25)) * 1000;
  },
  get sentryDsn() {
    return process.env.SENTRY_DSN || "";
  },
  get isTest() {
    return process.env.NODE_ENV === "test" || process.env.VITEST === "true";
  },
};
