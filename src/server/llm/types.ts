export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  /** Provider-specific data that must be echoed back with the call (Gemini thought signatures). */
  extra?: unknown;
}

export type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string; images?: string[] /* data: or https: URLs */ }
  | { role: "assistant"; content: string; tool_calls?: ToolCall[] }
  | { role: "tool"; content: string; tool_call_id: string; name: string };

export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON schema
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  tools?: ToolDef[];
  maxTokens?: number;
  temperature?: number;
}

export interface ChatResult {
  content: string;
  toolCalls: ToolCall[];
  usage: { tokensIn: number; tokensOut: number };
  model: string;
}

export interface LLMProvider {
  name: string;
  chat(req: ChatRequest): Promise<ChatResult>;
  embed(texts: string[]): Promise<number[][]>;
  transcribe(audio: Buffer, mime: string, filename: string): Promise<string>;
  describeImage(imageUrl: string, model: string, language: string): Promise<string>;
}

export const EMBEDDING_DIM = 1536;
