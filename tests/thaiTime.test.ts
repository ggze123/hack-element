import { describe, expect, it } from "vitest";
import { spokenThaiHour, thaiDayWord } from "@/lib/time/thaiTime";

// Bangkok is UTC+7: 08:00Z = 15:00 local.
const at = (bkkHour: number, day = 8) =>
  new Date(Date.UTC(2026, 11, day, bkkHour - 7)).toISOString();

describe("spokenThaiHour", () => {
  it.each([
    [0, "เที่ยงคืน"],
    [3, "ตี 3"],
    [6, "6 โมง"],
    [9, "9 โมง"],
    [12, "เที่ยง"],
    [15, "บ่าย 3"],
    [17, "5 โมงเย็น"],
    [19, "1 ทุ่ม"],
    [21, "3 ทุ่ม"],
  ])("%i:00 → %s", (h, word) => {
    expect(spokenThaiHour(at(h))).toBe(word);
  });
});

describe("thaiDayWord", () => {
  const now = at(15, 8);
  it("same Bangkok day is today", () => expect(thaiDayWord(at(3, 8), now)).toBe("วันนี้"));
  it("previous Bangkok day is yesterday", () => expect(thaiDayWord(at(15, 7), now)).toBe("เมื่อวาน"));
  it("older is blank", () => expect(thaiDayWord(at(15, 6), now)).toBe(""));
});
