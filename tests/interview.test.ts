import { describe, expect, it } from "vitest";
import { EMPTY_PROFILE, interviewTurn, parseHours, parseServices, type InterviewProfile, type InterviewTurn } from "@/server/engine/interview";

describe("onboarding interview (offline script)", () => {
  it("parses services with prices from free text", () => {
    expect(parseServices("Стрижка 5000, Борода — 3 000 тг, Камуфляж")).toEqual([
      { name: "Стрижка", price: "5 000 ₸" },
      { name: "Борода", price: "3 000 ₸" },
      { name: "Камуфляж", price: "" },
    ]);
    expect(parseServices("Haircut: 5000\nBeard 3000 ₸")).toEqual([
      { name: "Haircut", price: "5 000 ₸" },
      { name: "Beard", price: "3 000 ₸" },
    ]);
  });

  it("turns working hours text into a week schedule", () => {
    const h = parseHours("Пн–Сб 10:00–20:00")!;
    expect(h.mon).toEqual([["10:00", "20:00"]]);
    expect(h.sat).toEqual([["10:00", "20:00"]]);
    expect(h.sun).toEqual([]);
    expect(parseHours("ежедневно 09:00-21:00")!.sun).toEqual([["09:00", "21:00"]]);
    expect(parseHours("Mon–Fri 09:00–18:00")!.sat).toEqual([]);
    expect(parseHours("по записи")).toBeNull();
  });

  it("walks through the questions and fills the profile", async () => {
    let profile: InterviewProfile = EMPTY_PROFILE;
    let step = 0;
    const history: InterviewTurn[] = [];
    const answers = ["Барбершоп «Бритва» в Астане", "Стрижка 5000, Борода 3000", "Пн–Сб 10:00–20:00", "Астана, Мангилик Ел 1", "+7 701 123 45 67", "Нет"];
    let last;
    for (const a of answers) {
      history.push({ role: "user", content: a });
      const r = await interviewTurn(history, profile, step, "ru");
      if ("error" in r) throw new Error(r.error);
      profile = r.profile;
      step = r.step;
      history.push({ role: "assistant", content: r.reply });
      last = r;
    }
    expect(profile.business).toContain("Барбершоп");
    expect(profile.name).toBe("Бритва");
    expect(profile.services).toEqual([{ name: "Стрижка", price: "5 000 ₸" }, { name: "Борода", price: "3 000 ₸" }]);
    expect(profile.hours).toBe("Пн–Сб 10:00–20:00");
    expect(profile.address).toContain("Астана");
    expect(profile.phone).toBe("+7 701 123 45 67");
    expect(last?.ready).toBe(true);
  });
});
