import { describe, expect, it } from "vitest";
import { appendUniqueById } from "@/components/dashboard/shared";

describe("dashboard cursor page merging", () => {
  it("appends unseen rows in API order and keeps existing rows when pages overlap", () => {
    const first = [
      { id: "newest", value: "fresh" },
      { id: "shared", value: "newer value" },
    ];
    const next = [
      { id: "shared", value: "stale duplicate" },
      { id: "older", value: "older value" },
      { id: "older", value: "duplicate in same page" },
    ];

    expect(appendUniqueById(first, next)).toEqual([
      { id: "newest", value: "fresh" },
      { id: "shared", value: "newer value" },
      { id: "older", value: "older value" },
    ]);
  });

  it("leaves an empty final page unchanged", () => {
    const current = [{ id: "only", value: "visible" }];
    expect(appendUniqueById(current, [])).toEqual(current);
  });
});
