import { describe, expect, it } from "vitest";
import { mockChat } from "@/server/llm/mock";

function leadFrom(text: string) {
  const r = mockChat({
    model: "mock",
    messages: [
      { role: "system", content: "Business name: Test\nReply language: Russian\nMODE: chat" },
      { role: "user", content: text },
    ],
    tools: [{ name: "save_lead", description: "", parameters: {} }],
  } as never);
  return r.toolCalls?.[0]?.arguments as { name: string; phone: string } | undefined;
}

describe("lead name extraction (offline engine)", () => {
  it("takes a bare name and surname next to the phone", () => {
    expect(leadFrom("Арман Муратов 87023367482")).toMatchObject({ name: "Арман Муратов", phone: "87023367482" });
    expect(leadFrom("John Smith +7 702 336 74 82")).toMatchObject({ name: "John Smith" });
  });
  it("still understands explicit phrases", () => {
    expect(leadFrom("Меня зовут Арман, 87023367482")?.name).toBe("Арман");
  });
  it("does not mistake a greeting for a name", () => {
    expect(leadFrom("привет 87023367482")?.name).toBe("");
  });
});
