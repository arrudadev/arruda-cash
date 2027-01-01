import { ValidationError } from "@worker/platform/http/app-error";
import { describe, expect, it } from "vitest";
import { type PeriodRequest, resolvePeriod } from "./mcp.period";

const available = { firstMonth: "2026-09", currentMonth: "2027-03" };
const allClosed = ["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02"];

const totals = (request: PeriodRequest, changes: Partial<typeof available> = {}) =>
  resolvePeriod(request, { ...available, ...changes }, "totals");

describe("a range that ends before it starts", () => {
  it.each(["totals", "list"] as const)("is refused for %s, whatever data there is", (use) => {
    const request = { from: "2027-02", to: "2026-10" };

    expect(() => resolvePeriod(request, available, use)).toThrow(ValidationError);
    expect(() => resolvePeriod(request, { ...available, firstMonth: undefined }, use)).toThrow(
      ValidationError,
    );
  });
});

describe("a period without anything", () => {
  it.each([
    ["there is no transaction", {}, { firstMonth: undefined }, "no_transaction"],
    ["no month is closed", {}, { firstMonth: "2027-03" }, "no_closed_month"],
    ["what is asked is before the first month", { to: "2026-01" }, {}, "nothing_in_period"],
  ])("says that %s", (_, request, changes, reason) => {
    expect(totals(request, changes)).toMatchObject({ months: [], empty: reason });
  });
});

describe("the period of totals and averages", () => {
  it("is every closed month without one", () => {
    expect(totals({})).toEqual({ months: allClosed, includesCurrentMonth: false, notes: [] });
  });

  it("counts the months asked for back from the last closed one", () => {
    expect(totals({ lastMonths: 3 })).toEqual({
      months: ["2026-12", "2027-01", "2027-02"],
      includesCurrentMonth: false,
      notes: [],
    });
  });

  it("starts at the first month with data, and says so", () => {
    expect(totals({ lastMonths: 12 })).toEqual({
      months: allClosed,
      includesCurrentMonth: false,
      notes: ["There is nothing before 2026-09, so the period starts there."],
      startsAtFirstMonth: true,
    });
    expect(totals({ from: "2026-01", to: "2026-09" }).months).toEqual(["2026-09"]);
  });

  it("includes the current month only when it is asked for, and says so", () => {
    const note = "2027-03 is not over, and counts in the totals and averages.";

    expect(totals({ from: "2027-02", to: "2027-03" })).toEqual({
      months: ["2027-02", "2027-03"],
      includesCurrentMonth: true,
      notes: [note],
    });
    expect(totals({ from: "2027-03" }).months).toEqual(["2027-03"]);
    expect(totals({ from: "2027-01" }).months).toEqual(["2027-01", "2027-02"]);
  });

  it("goes no further than the current month", () => {
    const period = totals({ from: "2027-02", to: "2027-06" });

    expect(period.months).toEqual(["2027-02", "2027-03"]);
    expect(period.notes[0]).toContain("get_commitments");
  });

  it.each([
    ["nothing at all", {}, { firstMonth: undefined }, "There is no transaction yet."],
    ["only the current month", {}, { firstMonth: "2027-03" }, "There is no closed month yet."],
    [
      "a period before the data",
      { from: "2025-01", to: "2025-12" },
      {},
      "There is no month with transactions in the period asked for.",
    ],
    [
      "a period in the future",
      { from: "2027-05" },
      {},
      "There is no month with transactions in the period asked for.",
    ],
  ])("is empty with %s", (_, request, changes, note) => {
    const period = totals(request, changes);

    expect(period.months).toEqual([]);
    expect(period.notes.join(" ")).toContain(note);
  });
});

describe("the period of a list", () => {
  const list = (request: PeriodRequest) => resolvePeriod(request, available, "list");

  it("goes up to the current month without one, with nothing to tell", () => {
    expect(list({})).toEqual({
      months: [...allClosed, "2027-03"],
      includesCurrentMonth: true,
      notes: [],
    });
  });

  it("reaches the months ahead when asked", () => {
    expect(list({ from: "2027-05" }).months).toEqual(["2027-05"]);
    expect(list({ from: "2027-03", to: "2027-04" }).months).toEqual(["2027-03", "2027-04"]);
  });

  it("has a limit ahead", () => {
    const period = list({ to: "2099-12" });

    expect(period.months.at(-1)).toBe("2029-03");
    expect(period.notes).toEqual(["Nothing after 2029-03 is listed."]);
  });
});
