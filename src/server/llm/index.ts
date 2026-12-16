import { env } from "../env";
import { createMockProvider } from "./mock";
import { log } from "../logger";
import { GEMINI_HOST, hostIs, OPENROUTER_HOST } from "./hosts";
import { createGeminiProvider, createGroqProvider, createOpenAIProvider, createOpenRouterProvider } from "./openai";
import { FALLBACK_ORDER, FREE_TIER_MODELS, MODELS, modelInfo, type ModelInfo, type ProviderId } from "./models";
import type { ChatRequest, ChatResult, LLMProvider } from "./types";

/**
 * Provider for a project. The owner's own key (if set) is used instead of the platform key.
 * Without any OpenAI key, the offline mock provider is used (development / tests).
 */
export function getProvider(ownApiKey?: string | null): LLMProvider {
  if (ownApiKey) return createOpenAIProvider(ownApiKey);
  if (env.llmProvider === "openai" && env.openaiKey) return createOpenAIProvider(env.openaiKey);
  return createMockProvider();
}

/** Older setups point OPENAI_BASE_URL at Gemini or OpenRouter and keep that provider's key in OPENAI_API_KEY. */
export function legacyHost(u = env.openaiBaseUrl): "gemini" | "openrouter" | null {
  if (hostIs(u, GEMINI_HOST)) return "gemini";
  if (hostIs(u, OPENROUTER_HOST)) return "openrouter";
  return null;
}

function keyFor(provider: ProviderId, ownApiKey?: string | null): string {
  const legacy = legacyHost();
  if (provider === "openai") return ownApiKey || (legacy ? "" : env.openaiKey);
  if (provider === "gemini") return env.geminiKey || (legacy === "gemini" ? env.openaiKey : "");
  if (provider === "groq") return env.groqKey;
  return env.openrouterKey || (legacy === "openrouter" ? env.openaiKey : "");
}

/** The server's custom DEFAULT_MODEL (flagged `platform`) always goes through OPENAI_BASE_URL with OPENAI_API_KEY. */
function keyForModel(m: ModelInfo, ownApiKey?: string | null): string {
  return m.platform ? env.openaiKey : keyFor(m.provider, ownApiKey);
}

function createProvider(provider: ProviderId, key: string): LLMProvider {
  if (provider === "gemini") return createGeminiProvider(key);
  if (provider === "openrouter") return createOpenRouterProvider(key);
  if (provider === "groq") return createGroqProvider(key);
  return createOpenAIProvider(key);
}

/** Built-in model, or the server's own DEFAULT_MODEL when it is an id we don't list (served through OPENAI_BASE_URL, as before). */
function resolveModel(id: string): ModelInfo | undefined {
  const known = MODELS.find((m) => m.id === id);
  if (known) return known;
  if (id && id === env.defaultModel) return { id, provider: "openai", label: `${id} (server default)`, inPrice: 0, outPrice: 0, supportsTemperature: true, vision: false, platform: true };
  return undefined;
}

/** Can this model be served right now? (its provider has a key, and it is free-tier or the owner brought an OpenAI key) */
function isModelAvailable(m: ModelInfo, ownApiKey?: string | null): boolean {
  if (env.forceMock) return false;
  if (!keyForModel(m, ownApiKey)) return false;
  return FREE_TIER_MODELS.has(m.id) || !!m.platform || (!!ownApiKey && m.provider === "openai");
}

/** Models shown in the dashboard: everything whose provider has a key on this server (OpenAI models also with the bot owner's own key). */
export function offeredModels(currentModel?: string, hasOwnKey = false): (ModelInfo & { free: boolean })[] {
  // OpenAI models are listed only when an OpenAI key exists: the server's, or the bot owner's own.
  const list: ModelInfo[] = MODELS.filter((m) => env.forceMock || !!keyForModel(m, hasOwnKey ? "own" : null));
  // The server's DEFAULT_MODEL and the bot's current model are always shown, even if they are not built in.
  for (const id of new Set([env.defaultModel, currentModel])) {
    const extra = id ? resolveModel(id) : undefined;
    if (extra && !list.some((m) => m.id === extra.id)) list.push(extra);
    else if (id && !extra && !list.some((m) => m.id === id)) list.push({ id, provider: "openai", label: id, inPrice: 0, outPrice: 0, supportsTemperature: true, vision: false });
  }
  // "free" = the platform itself can serve it right now (the dashboard marks the others as needing the owner's own key).
  return list.map((m) => ({ ...m, free: (FREE_TIER_MODELS.has(m.id) || !!m.platform) && !!keyForModel(m) }));
}

/** Chosen model first, then the fallback order, then the default model; only models that can be served now. */
export function modelChain(preferred: string, ownApiKey?: string | null): ModelInfo[] {
  const ids = [preferred, ...FALLBACK_ORDER, env.defaultModel];
  const seen = new Set<string>();
  const out: ModelInfo[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const m = resolveModel(id);
    if (m && isModelAvailable(m, ownApiKey)) out.push(m);
  }
  return out;
}

/** True when at least one real model can answer. */
export function hasRealModel(): boolean {
  return modelChain(env.defaultModel).length > 0;
}

/** Models that recently failed are skipped for a while so a rate-limited model doesn't slow every reply. */
const cooldown = new Map<string, number>();
export function resetModelCooldowns() {
  cooldown.clear();
}

function cooldownMs(e: unknown): number {
  const status = (e as { status?: number }).status ?? 0;
  if (status === 401 || status === 402 || status === 403 || status === 404) return 10 * 60_000; // bad key / no credit / unknown model
  if (status === 400) return 0; // the request was the problem, not the model
  if (status === 429) return 60_000;
  if (e instanceof Error && e.name === "AbortError") return 60_000; // timed out
  return 20_000;
}

export interface FallbackChatResult extends ChatResult {
  /** The model that was originally requested, set when a different one answered. */
  fallbackFrom?: string;
}

/**
 * Chat with the project's model; if it fails (rate limit, outage, key problem), the next available model answers.
 * Without any configured provider the offline mock is used.
 */
export async function chatWithFallback(req: ChatRequest, ownApiKey?: string | null): Promise<FallbackChatResult> {
  const chain = modelChain(req.model, ownApiKey);
  if (!chain.length) return createMockProvider().chat(req);
  const now = Date.now();
  const ready = chain.filter((m) => (cooldown.get(m.id) ?? 0) <= now);
  // If everything is cooling down, try the whole chain anyway rather than fail.
  const attempts = ready.length ? ready : chain;
  let lastError: unknown;
  for (const m of attempts) {
    try {
      const r = await createProvider(m.provider, keyForModel(m, ownApiKey)).chat({ ...req, model: m.id });
      return m.id === req.model ? r : { ...r, fallbackFrom: req.model };
    } catch (e) {
      lastError = e;
      cooldown.set(m.id, Date.now() + cooldownMs(e));
      log.warn("llm_model_failed_trying_next", { model: m.id, error: (e as Error).message.slice(0, 200) });
    }
  }
  throw lastError;
}

export interface AiCheckResult {
  model: string;
  provider: ProviderId;
  ok: boolean;
  /** What the model answered, or the provider's own error text (API keys are removed). */
  detail: string;
  ms: number;
}

/**
 * Diagnosis for `npm run ai:check`: one tiny real call per model the app would use right now (the same chain as chatWithFallback),
 * so a bad key, an unknown model id or a blocked network shows up with the provider's own message instead of a generic page error.
 */
export async function checkAi(): Promise<{ mode: "real" | "mock"; note?: string; results: AiCheckResult[] }> {
  if (env.forceMock) return { mode: "mock", note: "LLM_PROVIDER=mock forces the offline AI, so no real model is called. Remove that line from .env.local and restart the app.", results: [] };
  const chain = modelChain(env.defaultModel);
  if (!chain.length) return { mode: "mock", note: "no API key is set (GEMINI_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY or OPENAI_API_KEY), so the offline AI answers.", results: [] };
  const secrets = [env.geminiKey, env.openrouterKey, env.groqKey, env.openaiKey].filter(Boolean);
  const redact = (text: string) => secrets.reduce((t, k) => t.split(k).join("***"), text);
  const results: AiCheckResult[] = [];
  for (const m of chain) {
    const started = Date.now();
    try {
      const r = await createProvider(m.provider, keyForModel(m)).chat({ model: m.id, messages: [{ role: "user", content: "Reply with the single word: ok" }], maxTokens: 20 });
      results.push({ model: m.id, provider: m.provider, ok: true, detail: `answered: "${r.content.trim().slice(0, 40)}"`, ms: Date.now() - started });
    } catch (e) {
      results.push({ model: m.id, provider: m.provider, ok: false, detail: redact(e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 300), ms: Date.now() - started });
    }
  }
  return { mode: "real", results };
}

export async function describeImageWithFallback(imageUrl: string, model: string, language: string, ownApiKey?: string | null): Promise<string> {
  const vision = modelInfo(model).vision;
  const r = await chatWithFallback(
    {
      model,
      maxTokens: 300,
      messages: [
        { role: "system", content: `Describe the image briefly and factually for a customer-support assistant. Mention any visible text, product, damage or document details. Answer in ${language}.` },
        { role: "user", content: "Describe this image.", images: vision ? [imageUrl] : [] },
      ],
    },
    ownApiKey,
  );
  return r.content;
}

export type { LLMProvider } from "./types";
