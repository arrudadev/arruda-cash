import { describe, expect, it } from "vitest";
import { transaction } from "../../../../../test/web/transactions-fixtures";
import { formatAmount, groupByDay, pageCount } from "./transactions";

describe("formatAmount", () => {
  it.each([
    [-34117, "−R$ 341,17"],
    [4117, "+R$ 41,17"],
    [-123456789, "−R$ 1.234.567,89"],
    [-5, "−R$ 0,05"],
    [0, "R$ 0,00"],
  ])("shows %i cents", (cents, text) => {
    expect(formatAmount(cents).replace(/\s/g, " ")).toBe(text);
  });
});

describe("groupByDay", () => {
  it("keeps the order and separates each day", () => {
    const [first, second, third] = [
      transaction({ id: "1", date: "2026-01-15" }),
      transaction({ id: "2", date: "2026-01-15" }),
      transaction({ id: "3", date: "2026-01-14" }),
    ];

    expect(groupByDay([first, second, third])).toEqual([
      { date: "2026-01-15", transactions: [first, second] },
      { date: "2026-01-14", transactions: [third] },
    ]);
  });
});

describe("pageCount", () => {
  it.each([
    [0, 1],
    [25, 1],
    [26, 2],
    [64, 3],
  ])("needs, for %i transactions, %i pages", (total, pages) => {
    expect(pageCount(total)).toBe(pages);
  });
});
