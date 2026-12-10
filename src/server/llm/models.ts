/** Models offered per project. Prices are USD per 1M tokens, used for internal cost monitoring only (nothing is billed). */
export interface ModelInfo {
  id: string;
  label: string;
  inPrice: number;
  outPrice: number;
  supportsTemperature: boolean;
  vision: boolean;
}

export const MODELS: ModelInfo[] = [
  { id: "gpt-4.1-mini", label: "GPT-4.1 mini (default, low cost)", inPrice: 0.4, outPrice: 1.6, supportsTemperature: true, vision: true },
  { id: "gpt-4.1-nano", label: "GPT-4.1 nano (cheapest)", inPrice: 0.1, outPrice: 0.4, supportsTemperature: true, vision: true },
  { id: "gpt-4o-mini", label: "GPT-4o mini", inPrice: 0.15, outPrice: 0.6, supportsTemperature: true, vision: true },
  { id: "gpt-5-nano", label: "GPT-5 nano", inPrice: 0.05, outPrice: 0.4, supportsTemperature: false, vision: true },
  { id: "gpt-5-mini", label: "GPT-5 mini", inPrice: 0.25, outPrice: 2, supportsTemperature: false, vision: true },
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash (Google)", inPrice: 0.3, outPrice: 2.5, supportsTemperature: true, vision: true },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Google)", inPrice: 0.1, outPrice: 0.4, supportsTemperature: true, vision: true },
  { id: "gpt-4.1", label: "GPT-4.1", inPrice: 2, outPrice: 8, supportsTemperature: true, vision: true },
  { id: "gpt-4o", label: "GPT-4o", inPrice: 2.5, outPrice: 10, supportsTemperature: true, vision: true },
  { id: "gpt-5", label: "GPT-5", inPrice: 1.25, outPrice: 10, supportsTemperature: false, vision: true },
  { id: "o4-mini", label: "o4-mini (reasoning)", inPrice: 1.1, outPrice: 4.4, supportsTemperature: false, vision: true },
  { id: "o3", label: "o3 (reasoning)", inPrice: 2, outPrice: 8, supportsTemperature: false, vision: true },
];

/** Expensive models need the owner's own API key; on the free quota the platform serves only low-cost ones. */
export const FREE_TIER_MODELS = new Set(["gpt-4.1-mini", "gpt-4.1-nano", "gpt-4o-mini", "gpt-5-nano", "gpt-5-mini", "gemini-3.5-flash", "gemini-3.5-flash-lite"]);

export function modelInfo(id: string): ModelInfo {
  return MODELS.find((m) => m.id === id) ?? MODELS[0];
}

export function estimateCost(model: string, tokensIn: number, tokensOut: number): number {
  const m = modelInfo(model);
  return (tokensIn * m.inPrice + tokensOut * m.outPrice) / 1_000_000;
}
