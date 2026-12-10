import { env } from "../env";
import { createMockProvider } from "./mock";
import { log } from "../logger";
import { createGeminiProvider, createGroqProvider, createOpenAIProvider, createOpenRouterProvider } from "./openai";
import { FALLBACK_ORDER, FREE_TIER_MODELS, MODELS, modelInfo, type ModelInfo, type ProviderId } from "./models";
import type { ChatRequest, ChatResult, LLMProvider } from "./types";

let override: LLMProvider | null = null;

/** Tests can inject a provider. */
export function setProviderOverride(p: LLMProvider | null) {
  override = p;
}

/**
 * Provider for a project. The owner's own key (if set) is used instead of the platform key.
 * Without any OpenAI key, the offline mock provider is used (development / tests).
 */
export function getProvider(ownApiKey?: string | null): LLMProvider {
  if (override) return override;
  if (ownApiKey) return createOpenAIProvider(ownApiKey);
  if (env.llmProvider === "openai" && env.openaiKey) return createOpenAIProvider(env.openaiKey);
  return createMockProvider();
}

function keyFor(provider: ProviderId, ownApiKey?: string | null): string {
  if (provider === "openai") return ownApiKey || env.openaiKey;
  if (provider === "gemini") return env.geminiKey;
  if (provider === "groq") return env.groqKey;
  return env.openrouterKey;
}

function createProvider(provider: ProviderId, key: string): LLMProvider {
  if (provider === "gemini") return createGeminiProvider(key);
  if (provider === "openrouter") return createOpenRouterProvider(key);
  if (provider === "groq") return createGroqProvider(key);
  return createOpenAIProvider(key);
}

/** Can this model be served right now? (its provider has a key, and it is free-tier or the owner brought an OpenAI key) */
export function isModelAvailable(m: ModelInfo, ownApiKey?: string | null): boolean {
  if (env.forceMock) return false;
  if (!keyFor(m.provider, ownApiKey)) return false;
  return FREE_TIER_MODELS.has(m.id) || (!!ownApiKey && m.provider === "openai");
}

/** Models shown in the dashboard: everything whose provider is configured on this server (plus the OpenAI list, which can use an owner key). */
export function offeredModels(): (ModelInfo & { free: boolean })[] {
  return MODELS.filter((m) => m.provider === "openai" || env.forceMock || !!keyFor(m.provider)).map((m) => ({ ...m, free: FREE_TIER_MODELS.has(m.id) }));
}

/** Chosen model first, then the fallback order, then the default model; only models that can be served now. */
export function modelChain(preferred: string, ownApiKey?: string | null): ModelInfo[] {
  const ids = [preferred, ...FALLBACK_ORDER, env.defaultModel];
  const seen = new Set<string>();
  const out: ModelInfo[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const m = MODELS.find((x) => x.id === id);
    if (m && isModelAvailable(m, ownApiKey)) out.push(m);
  }
  return out;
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
  if (override) return override.chat(req);
  const chain = modelChain(req.model, ownApiKey);
  if (!chain.length) return createMockProvider().chat(req);
  const now = Date.now();
  const ready = chain.filter((m) => (cooldown.get(m.id) ?? 0) <= now);
  // If everything is cooling down, try the whole chain anyway rather than fail.
  const attempts = ready.length ? ready : chain;
  let lastError: unknown;
  for (const m of attempts) {
    try {
      const r = await createProvider(m.provider, keyFor(m.provider, ownApiKey)).chat({ ...req, model: m.id });
      return m.id === req.model ? r : { ...r, fallbackFrom: req.model };
    } catch (e) {
      lastError = e;
      cooldown.set(m.id, Date.now() + cooldownMs(e));
      log.warn("llm_model_failed_trying_next", { model: m.id, error: (e as Error).message.slice(0, 200) });
    }
  }
  throw lastError;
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
