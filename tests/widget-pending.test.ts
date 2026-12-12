import { describe, expect, it } from "vitest";
import { dropEchoed } from "../src/components/widget/pending";

const msg = (id: string, text: string) => ({ id, role: "visitor" as const, text });

describe("dropEchoed (optimistic copies of messages the server now has)", () => {
  it("removes the copy of a stored message and keeps the others", () => {
    const pending = [msg("tmp-1", "hello"), msg("tmp-2", "price?")];
    expect(dropEchoed(pending, ["hello"]).map((m) => m.id)).toEqual(["tmp-2"]);
  });

  it("removes one copy per stored message when the same text was sent twice", () => {
    const pending = [msg("tmp-1", "yes"), msg("tmp-2", "yes")];
    expect(dropEchoed(pending, ["yes"]).map((m) => m.id)).toEqual(["tmp-2"]);
    expect(dropEchoed(pending, ["yes", "yes"])).toEqual([]);
  });

  it("is pure: calling it twice with the same input gives the same result (React may call updaters twice)", () => {
    const pending = [msg("tmp-1", "87026613478 Arman")];
    const echoed = ["87026613478 Arman"];
    const first = dropEchoed(pending, echoed);
    const second = dropEchoed(pending, echoed);
    expect(first).toEqual([]);
    expect(second).toEqual(first);
    expect(echoed).toEqual(["87026613478 Arman"]); // input not modified
    expect(pending).toHaveLength(1);
  });

  it("leaves everything when nothing was echoed", () => {
    const pending = [msg("tmp-1", "hi")];
    expect(dropEchoed(pending, [])).toEqual(pending);
  });
});
