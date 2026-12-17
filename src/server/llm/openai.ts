import { env } from "../env";
import type { ChatMessage, ChatRequest, ChatResult, LLMProvider, ToolCall } from "./types";
import { GEMINI_HOST, hostIs, OPENROUTER_HOST } from "./hosts";
import { modelInfo } from "./models";

class LLMHttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

interface Endpoint {
  name: string;
  baseUrl: string;
  /** Extra chat body fields for this API (e.g. reasoning limits). */
  chatExtras?: Record<string, unknown>;
  /** Minimum output tokens: "thinking" models spend part of the budget before answering. */
  minOutputTokens?: number;
}

async function call(ep: Endpoint, apiKey: string, path: string, body: unknown, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(ep.baseUrl + path, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new LLMHttpError(`${ep.name} ${path} ${res.status}: ${text.slice(0, 300)}`, res.status);
    }
    return res.json();
  } finally {
    clearTimeout(timer);
  }
}

function toOpenAI(m: ChatMessage): Record<string, unknown> {
  switch (m.role) {
    case "user":
      if (m.images?.length) {
        return {
          role: "user",
          content: [{ type: "text", text: m.content }, ...m.images.map((url) => ({ type: "image_url", image_url: { url } }))],
        };
      }
      return { role: "user", content: m.content };
    case "assistant":
      return {
        role: "assistant",
        content: m.content || null,
        ...(m.tool_calls?.length
          ? {
              tool_calls: m.tool_calls.map((tc) => ({
                id: tc.id,
                type: "function",
                function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
                ...(tc.extra ? { extra_content: tc.extra } : {}),
              })),
            }
          : {}),
      };
    case "tool":
      return { role: "tool", tool_call_id: m.tool_call_id, content: m.content };
    default:
      return { role: "system", content: m.content };
  }
}

export function createOpenAIProvider(apiKey: string): LLMProvider {
  return createCompatProvider({ name: "openai", baseUrl: env.openaiBaseUrl }, apiKey);
}

/** Gemini's OpenAI-compatible endpoint. */
export function createGeminiProvider(apiKey: string): LLMProvider {
  return createCompatProvider({ name: "gemini", baseUrl: env.geminiBaseUrl, chatExtras: { reasoning_effort: "low" }, minOutputTokens: 2048 }, apiKey);
}

export function createOpenRouterProvider(apiKey: string): LLMProvider {
  return createCompatProvider({ name: "openrouter", baseUrl: env.openrouterBaseUrl, minOutputTokens: 2048 }, apiKey);
}

export function createGroqProvider(apiKey: string): LLMProvider {
  return createCompatProvider({ name: "groq", baseUrl: env.groqBaseUrl, minOutputTokens: 2048 }, apiKey);
}

/** OpenRouter names embedding models with their vendor ("openai/text-embedding-3-small"); stored chunks keep the plain name. */
function wireEmbeddingModel(ep: Endpoint): string {
  const m = env.embeddingModel;
  return hostIs(ep.baseUrl, OPENROUTER_HOST) && !m.includes("/") ? `openai/${m}` : m;
}

function createCompatProvider(ep: Endpoint, apiKey: string): LLMProvider {
  return {
    name: ep.name,
    async chat(req: ChatRequest): Promise<ChatResult> {
      const info = modelInfo(req.model);
      const body: Record<string, unknown> = {
        model: req.model,
        messages: req.messages.map(toOpenAI),
        ...ep.chatExtras,
      };
      // Pointing OPENAI_BASE_URL at Gemini / OpenRouter still works: Gemini wants max_tokens; OpenRouter reasoning models spend budget thinking.
      const legacyGemini = hostIs(ep.baseUrl, GEMINI_HOST);
      body[legacyGemini ? "max_tokens" : "max_completion_tokens"] = Math.max(req.maxTokens ?? 800, ep.minOutputTokens ?? 0) + (hostIs(ep.baseUrl, OPENROUTER_HOST) ? 1500 : 0);
      if (info.supportsTemperature) body.temperature = req.temperature ?? 0.4;
      if (req.tools?.length) {
        body.tools = req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
      }
      const data = await call(ep, apiKey, "/chat/completions", body);
      const choice = data.choices?.[0]?.message ?? {};
      const toolCalls: ToolCall[] = (choice.tool_calls ?? []).map((tc: { id: string; extra_content?: unknown; function: { name: string; arguments: string } }) => {
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(tc.function.arguments || "{}");
        } catch {
          args = {};
        }
        return { id: tc.id, name: tc.function.name, arguments: args, ...(tc.extra_content ? { extra: tc.extra_content } : {}) };
      });
      return {
        content: choice.content ?? "",
        toolCalls,
        usage: { tokensIn: data.usage?.prompt_tokens ?? 0, tokensOut: data.usage?.completion_tokens ?? 0 },
        model: req.model,
      };
    },
    async embed(texts: string[]) {
      if (!texts.length) return [];
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += 64) {
        const batch = texts.slice(i, i + 64).map((t) => t.slice(0, 8000));
        const data = await call(ep, apiKey, "/embeddings", { model: wireEmbeddingModel(ep), input: batch, dimensions: 1536 });
        for (const d of data.data) out.push(d.embedding);
      }
      return out;
    },
    async transcribe(audio: Buffer, mime: string, filename: string) {
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(audio)], { type: mime }), filename);
      form.append("model", env.transcribeModel);
      const res = await fetch(ep.baseUrl + "/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });
      if (!res.ok) throw new Error(`OpenAI transcription ${res.status}`);
      const data = await res.json();
      return String(data.text ?? "");
    },
    async describeImage(imageUrl: string, model: string, language: string) {
      const r = await this.chat({
        model,
        maxTokens: 300,
        messages: [
          { role: "system", content: `Describe the image briefly and factually for a customer-support assistant. Mention any visible text, product, damage or document details. Answer in ${language}.` },
          { role: "user", content: "Describe this image.", images: [imageUrl] },
        ],
      });
      return r.content;
    },
  };
}
