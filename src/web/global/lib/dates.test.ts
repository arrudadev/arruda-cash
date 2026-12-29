import { describe, expect, it } from "vitest";
import {
  addMonths,
  currentMonth,
  formatDay,
  formatMonth,
  formatShortDate,
  isMonth,
  monthsOfYear,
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

describe("formatShortDate", () => {
  it.each([
    ["2026-01-05", "05/01"],
    ["2025-12-31", "31/12/2025"],
  ])("shortens %s", (day, text) => {
    expect(formatShortDate(day, now)).toBe(text);
  });
});

describe("months", () => {
  it("names a month", () => {
    expect(formatMonth("2026-03")).toBe("março de 2026");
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
    ["2026-12", 1, "2027-01"],
    ["2026-01", -3, "2025-10"],
    ["2026-05", 12, "2027-05"],
    ["2000-02", -2, "2000-02"],
    ["2099-12", 1, "2099-12"],
  ])("moves from %s by %i to %s, without leaving the years accepted", (month, count, moved) => {
    expect(addMonths(month, count)).toBe(moved);
  });

  it("lists the months of a year", () => {
    const months = monthsOfYear("2026-05");

    expect(months).toHaveLength(12);
    expect(months[0]).toBe("2026-01");
    expect(months.at(-1)).toBe("2026-12");
  });
});
