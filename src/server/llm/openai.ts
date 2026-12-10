import { env } from "../env";
import type { ChatMessage, ChatRequest, ChatResult, LLMProvider, ToolCall } from "./types";
import { modelInfo } from "./models";

async function call(apiKey: string, path: string, body: unknown, timeoutMs = 60000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(env.openaiBaseUrl + path, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`OpenAI ${path} ${res.status}: ${text.slice(0, 300)}`);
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
  return {
    name: "openai",
    async chat(req: ChatRequest): Promise<ChatResult> {
      const info = modelInfo(req.model);
      const body: Record<string, unknown> = {
        model: req.model,
        messages: req.messages.map(toOpenAI),
      };
      // Google's OpenAI-compatible endpoint (Gemini) expects the older max_tokens name.
      body[env.openaiBaseUrl.includes("generativelanguage.googleapis.com") ? "max_tokens" : "max_completion_tokens"] = (req.maxTokens ?? 800) + (env.openaiBaseUrl.includes("openrouter.ai") ? 1500 : 0); // OpenRouter reasoning models spend part of the budget on thinking
      if (info.supportsTemperature) body.temperature = req.temperature ?? 0.4;
      if (req.tools?.length) {
        body.tools = req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
      }
      const data = await call(apiKey, "/chat/completions", body);
      const choice = data.choices?.[0]?.message ?? {};
      const toolCalls: ToolCall[] = (choice.tool_calls ?? []).map((tc: { id: string; function: { name: string; arguments: string } }) => {
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(tc.function.arguments || "{}");
        } catch {
          args = {};
        }
        return { id: tc.id, name: tc.function.name, arguments: args };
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
        const data = await call(apiKey, "/embeddings", { model: env.embeddingModel, input: batch, dimensions: 1536 });
        for (const d of data.data) out.push(d.embedding);
      }
      return out;
    },
    async transcribe(audio: Buffer, mime: string, filename: string) {
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(audio)], { type: mime }), filename);
      form.append("model", env.transcribeModel);
      const res = await fetch(env.openaiBaseUrl + "/audio/transcriptions", {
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
