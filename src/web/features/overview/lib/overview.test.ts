import { describe, expect, it } from "vitest";
import { category } from "../../../../../test/web/categories-fixtures";
import {
  categoryRows,
  describeComparison,
  describePending,
  describeShare,
  monthTitle,
  type ShownOverview,
  transactionsPath,
} from "./overview";

const spaced = (text: string | undefined) => text?.replace(/\s/g, " ");

const month = (changes: Partial<ShownOverview> = {}): ShownOverview => ({
  month: "2026-01",
  hasAny: true,
  spentCents: 100000,
  previousSpentCents: 448620,
  count: 1,
  categories: [],
  uncategorized: 0,
  review: 0,
  ...changes,
});

describe("describeComparison", () => {
  const today = "2026-01";

  it.each([
    [
      "only says how the month before ended, in the current one",
      {},
      "Dezembro fechou em R$ 4.486,20.",
    ],
    [
      "shows with a plus a month before that gave money back",
      { previousSpentCents: -1000 },
      "Dezembro fechou em +R$ 10,00.",
    ],
    [
      "says how much more was spent in a month that is over",
      { month: "2025-12", spentCents: 481240 },
      "R$ 326,20 a mais que em novembro.",
    ],
    [
      "says how much less",
      { month: "2025-12", spentCents: 448619 },
      "R$ 0,01 a menos que em novembro.",
    ],
    ["says when it is the same", { month: "2025-12", spentCents: 448620 }, "Igual a novembro."],
    ["has nothing to say of a month to come", { month: "2026-02" }, undefined],
    ["has nothing to say without the month before", { previousSpentCents: null }, undefined],
  ])("%s", (_, changes, text) => {
    expect(spaced(describeComparison(month(changes), today))).toBe(text);
  });
});

describe("categoryRows", () => {
  const spent = (categoryId: string | null, spentCents: number, previousSpentCents = 0) => ({
    categoryId,
    spentCents,
    previousSpentCents,
  });
  const market = category();

  it("goes from the biggest, with what has no category among them", () => {
    const rows = categoryRows(
      [spent("category-1", 2500), spent(null, 7500), spent("other", 0, 100)],
      [market],
    );

    expect(rows).toMatchObject([
      { name: "Sem categoria", category: undefined, share: 0.75, width: 100 },
      { name: "Mercado", category: market, share: 0.25 },
      { name: "Outra categoria", category: undefined, share: 0, width: 0 },
    ]);
    expect(rows[1]?.width).toBeCloseTo(33.33, 1);
  });

  it("gives no share to what gave money back, and leaves it out of the whole", () => {
    const rows = categoryRows([spent("category-1", -500), spent(null, 1000)], [market]);

    expect(rows).toMatchObject([
      { name: "Sem categoria", share: 1, width: 100 },
      { name: "Mercado", share: null, width: 0 },
    ]);
  });

  it("puts the one with more in the month before first among the equal ones, then by name", () => {
    const rows = categoryRows(
      [spent("b", 0, 100), spent("z", 0, 500), spent("a", 0, 100)],
      [
        category({ id: "a", name: "Água" }),
        category({ id: "b", name: "Bar" }),
        category({ id: "z", name: "Zoo" }),
      ],
    );

    expect(rows.map(({ name }) => name)).toEqual(["Zoo", "Água", "Bar"]);
  });

  it("has no share nor bar to divide when nothing was spent", () => {
    expect(categoryRows([spent(null, 0, 100)], [])).toMatchObject([{ share: 0, width: 0 }]);
  });
});

describe("describeShare", () => {
  it.each([
    [0.4512, "45%"],
    [1, "100%"],
    [0, "0%"],
    [0.001, "<1%"],
  ])("describes %s as %s", (share, text) => {
    expect(describeShare(share)).toBe(text);
  });
});

describe("describePending", () => {
  it.each([
    [1, 0, "1 lançamento sem categoria"],
    [3, 0, "3 lançamentos sem categoria"],
    [0, 1, "1 lançamento para revisar"],
    [0, 2, "2 lançamentos para revisar"],
    [1, 1, "1 lançamento sem categoria e 1 para revisar"],
    [3, 2, "3 lançamentos sem categoria e 2 para revisar"],
  ])("describes %i without category and %i to review", (uncategorized, review, text) => {
    expect(describePending(uncategorized, review)).toBe(text);
  });
});

describe("monthTitle", () => {
  it("starts with a capital letter", () => {
    expect(monthTitle("2026-03")).toBe("Março");
  });
});

describe("transactionsPath", () => {
  it("puts the month and the filters in the address", () => {
    expect(transactionsPath({ month: "2026-01", category: "none" })).toBe(
      "/transactions?month=2026-01&category=none",
    );
  });
});
