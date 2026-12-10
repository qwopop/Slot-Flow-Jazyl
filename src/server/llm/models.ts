/** Models offered per project. Prices are USD per 1M tokens, used for internal cost monitoring only (nothing is billed). */
export type ProviderId = "openai" | "gemini" | "openrouter" | "groq";

export interface ModelInfo {
  id: string;
  /** Which API serves the model. Gemini, OpenRouter and Groq use platform keys from the server environment. */
  provider: ProviderId;
  label: string;
  inPrice: number;
  outPrice: number;
  supportsTemperature: boolean;
  vision: boolean;
  /** Served with the platform key even though it is not in the built-in free list (the server's custom DEFAULT_MODEL). */
  platform?: boolean;
}

export const MODELS: ModelInfo[] = [
  { id: "gpt-4.1-mini", provider: "openai", label: "GPT-4.1 mini (default, low cost)", inPrice: 0.4, outPrice: 1.6, supportsTemperature: true, vision: true },
  { id: "gpt-4.1-nano", provider: "openai", label: "GPT-4.1 nano (cheapest)", inPrice: 0.1, outPrice: 0.4, supportsTemperature: true, vision: true },
  { id: "gpt-4o-mini", provider: "openai", label: "GPT-4o mini", inPrice: 0.15, outPrice: 0.6, supportsTemperature: true, vision: true },
  { id: "gpt-5-nano", provider: "openai", label: "GPT-5 nano", inPrice: 0.05, outPrice: 0.4, supportsTemperature: false, vision: true },
  { id: "gpt-5-mini", provider: "openai", label: "GPT-5 mini", inPrice: 0.25, outPrice: 2, supportsTemperature: false, vision: true },
  { id: "gpt-4.1", provider: "openai", label: "GPT-4.1", inPrice: 2, outPrice: 8, supportsTemperature: true, vision: true },
  { id: "gpt-4o", provider: "openai", label: "GPT-4o", inPrice: 2.5, outPrice: 10, supportsTemperature: true, vision: true },
  { id: "gpt-5", provider: "openai", label: "GPT-5", inPrice: 1.25, outPrice: 10, supportsTemperature: false, vision: true },
  { id: "o4-mini", provider: "openai", label: "o4-mini (reasoning)", inPrice: 1.1, outPrice: 4.4, supportsTemperature: false, vision: true },
  { id: "o3", provider: "openai", label: "o3 (reasoning)", inPrice: 2, outPrice: 8, supportsTemperature: false, vision: true },
  { id: "gemini-3.5-flash", provider: "gemini", label: "Gemini 3.5 Flash (Google)", inPrice: 0.3, outPrice: 2.5, supportsTemperature: true, vision: true },
  { id: "gemini-3.5-flash-lite", provider: "gemini", label: "Gemini 3.5 Flash-Lite (Google)", inPrice: 0.1, outPrice: 0.4, supportsTemperature: true, vision: true },
  { id: "nvidia/nemotron-3.5-super-vl:free", provider: "openrouter", label: "Nemotron 3.5 Super VL (OpenRouter, free)", inPrice: 0, outPrice: 0, supportsTemperature: true, vision: true },
  { id: "nvidia/nemotron-3-ultra-550b-a55b:free", provider: "openrouter", label: "Nemotron 3 Ultra 550B (OpenRouter, free)", inPrice: 0, outPrice: 0, supportsTemperature: true, vision: false },
  { id: "meta/muse-ember-1.1:free", provider: "openrouter", label: "Meta Muse Ember 1.1 (OpenRouter, free)", inPrice: 0, outPrice: 0, supportsTemperature: true, vision: true },
  { id: "nvidia/nemotron-3.5-lightning:free", provider: "openrouter", label: "Nemotron 3.5 Lightning (OpenRouter, free)", inPrice: 0, outPrice: 0, supportsTemperature: true, vision: false },
  { id: "google/gemma-4-26b-a4b-it:free", provider: "openrouter", label: "Gemma 4 26B (OpenRouter, free)", inPrice: 0, outPrice: 0, supportsTemperature: true, vision: true },
  { id: "openai/gpt-oss-120b", provider: "groq", label: "GPT-OSS 120B (Groq)", inPrice: 0.15, outPrice: 0.6, supportsTemperature: true, vision: false },
  { id: "openai/gpt-oss-20b", provider: "groq", label: "GPT-OSS 20B (Groq, fast)", inPrice: 0.075, outPrice: 0.3, supportsTemperature: true, vision: false },
  { id: "qwen/qwen3.8-27b", provider: "groq", label: "Qwen 3.8 27B (Groq)", inPrice: 0.3, outPrice: 0.6, supportsTemperature: true, vision: false },
];

/** Expensive models need the owner's own API key; on the free quota the platform serves only low-cost ones. */
export const FREE_TIER_MODELS = new Set([
  "gpt-4.1-mini", "gpt-4.1-nano", "gpt-4o-mini", "gpt-5-nano", "gpt-5-mini",
  "gemini-3.5-flash", "gemini-3.5-flash-lite", "nvidia/nemotron-3.5-super-vl:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free", "meta/muse-ember-1.1:free", "nvidia/nemotron-3.5-lightning:free", "google/gemma-4-26b-a4b-it:free",
  "openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b",
]);

/**
 * Order in which other models are tried when the chosen one fails (rate limit, outage, bad key).
 * Cheap, reliable models first; the configured default model is always appended last.
 */
export const FALLBACK_ORDER = ["gpt-4.1-mini", "gemini-3.5-flash-lite", "openai/gpt-oss-120b", "gpt-4.1-nano", "gpt-4o-mini", "openai/gpt-oss-20b", "qwen/qwen3.8-27b", "nvidia/nemotron-3.5-super-vl:free", "google/gemma-4-26b-a4b-it:free", "nvidia/nemotron-3.5-lightning:free", "meta/muse-ember-1.1:free", "nvidia/nemotron-3-ultra-550b-a55b:free", "gemini-3.5-flash"];

export function modelInfo(id: string): ModelInfo {
  return MODELS.find((m) => m.id === id) ?? MODELS[0];
}

export function estimateCost(model: string, tokensIn: number, tokensOut: number): number {
  const m = modelInfo(model);
  return (tokensIn * m.inPrice + tokensOut * m.outPrice) / 1_000_000;
}
