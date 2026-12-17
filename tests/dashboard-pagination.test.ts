import { describe, expect, it } from "vitest";
import { appendUniqueById } from "@/components/dashboard/shared";
import { getDict } from "@/i18n";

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

  it.each(["en", "ru", "kk"] as const)("provides accessible pagination labels in %s", (locale) => {
    const dict = getDict(locale);
    expect(dict.dash.dialogs.loadMore.trim()).not.toBe("");
    expect(dict.dash.dialogs.loadingMore.trim()).not.toBe("");
    expect(dict.dash.dialogs.endOfList.trim()).not.toBe("");
    expect(dict.dash.leads.loadMore.trim()).not.toBe("");
    expect(dict.dash.leads.loadingMore.trim()).not.toBe("");
    expect(dict.dash.leads.endOfList.trim()).not.toBe("");
  });

  it("leaves an empty final page unchanged", () => {
    const current = [{ id: "only", value: "visible" }];
    expect(appendUniqueById(current, [])).toEqual(current);
  });
});
