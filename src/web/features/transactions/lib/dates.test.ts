import { describe, expect, it } from "vitest";
import {
  currentMonth,
  formatDay,
  formatMonth,
  formatShortMonth,
  isMonth,
  monthOptions,
} from "./dates";

const now = new Date(2026, 0, 31, 12);

describe("formatDay", () => {
  it.each([
    ["2026-01-15", "15 de janeiro, quinta"],
    ["2026-01-01", "1 de janeiro, quinta"],
    ["2026-01-17", "17 de janeiro, sábado"],
    ["2025-12-31", "31 de dezembro de 2025, quarta"],
  ])("describes %s", (day, text) => {
    expect(formatDay(day, now)).toBe(text);
  });
});

describe("months", () => {
  it("names a month", () => {
    expect(formatMonth("2026-03")).toBe("março de 2026");
    expect(formatShortMonth("2026-03")).toBe("mar 2026");
    expect(currentMonth(now)).toBe("2026-01");
  });

  it.each([
    ["2026-12", true],
    ["2026-13", false],
    ["2026-1", false],
    ["2026-01-15", false],
    ["", false],
    [null, false],
  ])("tells whether %j is a month", (value, expected) => {
    expect(isMonth(value)).toBe(expected);
  });

  it.each([
    ["2026-01", "2027-01", "2025-01", 25],
    ["2025-01", "2027-01", "2024-01", 37],
    ["2027-01", "2028-01", "2025-01", 37],
  ])("offers a year around %s and today", (selected, first, last, count) => {
    const options = monthOptions(selected, now);

    expect(options[0]).toBe(first);
    expect(options.at(-1)).toBe(last);
    expect(options).toHaveLength(count);
    expect(options).toContain(selected);
  });
});
