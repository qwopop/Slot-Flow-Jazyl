import { env } from "../env";
import { createMockProvider } from "./mock";
import { createOpenAIProvider } from "./openai";
import type { LLMProvider } from "./types";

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

export type { LLMProvider } from "./types";
