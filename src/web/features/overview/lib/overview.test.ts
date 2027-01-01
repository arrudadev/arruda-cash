import { describe, expect, it } from "vitest";
import { account, bank, overview } from "../../../../../test/web/accounts-fixtures";
import { category } from "../../../../../test/web/categories-fixtures";
import {
  accountRows,
  barHeights,
  categoryRows,
  commitmentsPeriod,
  committedBars,
  describeCommittedMonth,
  describeComparison,
  describePending,
  describeShare,
  describeSpentMonth,
  filteredTitle,
  formatBarValue,
  hasPreviousMonth,
  historyBars,
  historyEnd,
  monthTitle,
  overviewPath,
  type ShownOverview,
  spentTitle,
  transactionsPath,
} from "./overview";

const spaced = (text: string | undefined) => text?.replace(/\s/g, " ");

const month = (changes: Partial<ShownOverview> = {}): ShownOverview => ({
  month: "2026-01",
  hasAny: true,
  spentCents: 100000,
  previousSpentCents: 448620,
  count: 1,
  everyday: { spentCents: 100000, previousSpentCents: 448620, count: 1 },
  commitments: { spentCents: 0, previousSpentCents: null, count: 0 },
  categories: [],
  uncategorized: 0,
  review: 0,
  months: [],
  accounts: [],
  importStart: null,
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
    [1, 0, "1 lançamento para revisar", "Sem categoria."],
    [3, 0, "3 lançamentos para revisar", "Sem categoria."],
    [0, 1, "1 lançamento para revisar", "Não aparece mais no banco."],
    [0, 2, "2 lançamentos para revisar", "Não aparecem mais no banco."],
    [1, 1, "2 lançamentos para revisar", "1 sem categoria e 1 que não aparece mais no banco."],
    [3, 2, "5 lançamentos para revisar", "3 sem categoria e 2 que não aparecem mais no banco."],
  ])(
    "describes %i without category and %i that vanished",
    (uncategorized, review, title, description) => {
      expect(describePending(uncategorized, review)).toEqual({ title, description });
    },
  );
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

  it("takes the type along when there is one", () => {
    expect(transactionsPath({ month: "2026-01", type: "everyday" })).toBe(
      "/transactions?month=2026-01&type=everyday",
    );
    expect(transactionsPath({ month: "2026-01", type: undefined })).toBe(
      "/transactions?month=2026-01",
    );
  });
});

describe("historyEnd", () => {
  it.each([
    ["the current month", "2026-01", "2026-01"],
    ["a month among the last twelve", "2025-02", "2026-01"],
    ["a month before them", "2025-01", "2025-01"],
    ["a month to come", "2026-02", "2026-02"],
  ])("ends the history of %s", (_, open, end) => {
    expect(historyEnd(open, "2026-01")).toBe(end);
  });
});

describe("historyBars", () => {
  const total = (month: string, spentCents: number, count = 1) => ({ month, spentCents, count });
  const monthsOf = (bars: { month: string }[]) => bars.map(({ month }) => month);

  it("starts at the first month with something", () => {
    const bars = historyBars(
      [total("2025-10", 0, 0), total("2025-11", 500), total("2025-12", 0, 0)],
      "2025-12",
    );

    expect(monthsOf(bars)).toEqual(["2025-11", "2025-12"]);
  });

  it("starts at the open month when it is before that one", () => {
    const bars = historyBars([total("2025-10", 0, 0), total("2025-11", 500)], "2025-10");

    expect(monthsOf(bars)).toEqual(["2025-10", "2025-11"]);
  });

  it("has the open month even when nothing counts in any month", () => {
    expect(monthsOf(historyBars([total("2026-01", 0, 0)], "2026-01"))).toEqual(["2026-01"]);
  });

  it("starts at a month that adds up to nothing but has transactions", () => {
    expect(historyBars([total("2026-01", 0, 2), total("2026-02", 1)], "2026-02")).toHaveLength(2);
  });
});

describe("barHeights", () => {
  it("is in relation to the biggest, with none for what gave money back", () => {
    expect(barHeights([500, 0, -100, 2000])).toEqual([25, 0, 0, 100]);
    expect(barHeights([0, -1])).toEqual([0, 0]);
  });
});

describe("describeSpentMonth", () => {
  const today = "2026-01";

  it.each([
    [
      "says how the month before ended, in the current one",
      {},
      "Em janeiro: R$ 1.000,00. Dezembro fechou em R$ 4.486,20.",
    ],
    [
      "says the difference of a month that is over",
      { month: "2025-12", spentCents: 30000, previousSpentCents: 35000 },
      "Em dezembro: R$ 300,00, R$ 50,00 a menos que em novembro.",
    ],
    [
      "says when it is the same",
      { month: "2025-12", spentCents: 448620 },
      "Em dezembro: R$ 4.486,20, igual a novembro.",
    ],
    ["compares nothing in a month to come", { month: "2026-02" }, "Em fevereiro: R$ 1.000,00."],
    [
      "compares nothing without the month before",
      { previousSpentCents: null },
      "Em janeiro: R$ 1.000,00.",
    ],
  ])("%s", (_, changes, text) => {
    expect(spaced(describeSpentMonth(month(changes), today))).toBe(text);
  });
});

describe("commitmentsPeriod", () => {
  const today = "2026-01";

  it.each([
    ["the current month", "2026-01", null, "2025-11", "2025-12", "2026-11"],
    ["the first of them", "2025-12", null, "2025-11", "2025-12", "2026-11"],
    ["the last of them", "2026-11", null, "2025-11", "2025-12", "2026-11"],
    ["one after them", "2026-12", null, "2026-10", "2026-11", "2027-10"],
    ["one before them", "2025-11", null, "2025-09", "2025-10", "2026-09"],
    [
      "the current one, with an older first month",
      "2026-01",
      "2025-06",
      "2025-11",
      "2025-12",
      "2026-11",
    ],
    ["the current one, which is the first", "2026-01", "2026-01", "2026-01", "2026-01", "2026-12"],
    ["one before the first", "2025-06", "2025-12", "2025-12", "2025-12", "2026-11"],
  ])("of %s", (_, month, importStart, from, first, until) => {
    expect(commitmentsPeriod(month, importStart, today)).toEqual({ from, first, until });
  });
});

describe("committed months", () => {
  const committed = (month: string, billsCents: number, installmentsCents = 0) => ({
    month,
    billsCents,
    installmentsCents,
  });
  const months = [
    committed("2025-12", 100),
    committed("2026-01", 100, 50),
    committed("2026-02", 80),
  ];

  it("leaves out what is before the first, but for the open month", () => {
    const monthsOf = (bars: { month: string }[]) => bars.map(({ month }) => month);

    expect(monthsOf(committedBars(months, "2026-01", undefined))).toEqual(["2026-01", "2026-02"]);
    expect(monthsOf(committedBars(months, "2026-01", committed("2026-02", 80)))).toEqual([
      "2026-01",
      "2026-02",
    ]);
    // In the place of the last, so that they stay as many.
    expect(monthsOf(committedBars(months, "2026-01", committed("2025-09", 1)))).toEqual([
      "2025-09",
      "2026-01",
    ]);
  });

  it.each([
    [committed("2026-01", 100, 50), "Em janeiro: R$ 1,50, R$ 0,50 a mais que em dezembro."],
    [committed("2026-02", 80), "Em fevereiro: R$ 0,80, R$ 0,70 a menos que em janeiro."],
    [committed("2025-12", 100), "Em dezembro: R$ 1,00."],
  ])("tells the open one and the difference to the one before", (open, text) => {
    expect(spaced(describeCommittedMonth(months, open))).toBe(text);
  });
});

describe("accountRows", () => {
  const accounts = overview({
    banks: [
      bank({
        accounts: [
          account(),
          account({ id: "card", originalName: "Cartão", type: "credit_card" }),
          account({ id: "off", originalName: "Desligada", syncEnabled: false }),
        ],
      }),
    ],
  });

  it("has every account that is on, and one that is off only with something", () => {
    expect(accountRows([], accounts, "all").rows.map(({ name }) => name)).toEqual([
      "Cartão",
      "Conta corrente",
    ]);
    expect(
      accountRows([{ accountId: "off", spentCents: 100 }], accounts, "all").rows,
    ).toMatchObject([
      { name: "Desligada", filterable: false, share: 1, width: 100 },
      { name: "Cartão", filterable: true, share: 0 },
      { name: "Conta corrente", filterable: true, share: 0 },
    ]);
  });

  it("keeps to the kind asked for, which the shares and the sum are of", () => {
    const totals = [
      { accountId: "account-1", spentCents: 300 },
      { accountId: "card", spentCents: 100 },
    ];

    expect(accountRows(totals, accounts, "cards")).toMatchObject({
      spentCents: 100,
      rows: [{ name: "Cartão", share: 1 }],
    });
    expect(accountRows(totals, accounts, "accounts")).toMatchObject({
      spentCents: 300,
      rows: [{ name: "Conta corrente", share: 1 }],
    });
  });
});

describe("titles", () => {
  it("say what is filtered", () => {
    expect(filteredTitle("Por categoria", undefined)).toBe("Por categoria");
    expect(filteredTitle("Por categoria", "commitments")).toBe("Por categoria · só fixos");
    expect(spentTitle("everyday")).toBe("Gastos variáveis");
  });
});

describe("hasPreviousMonth", () => {
  it.each([
    [null, true],
    ["2025-12", true],
    ["2026-01", false],
    ["2026-05", false],
  ])("of January, with %s as the first month, is %s", (importStart, compared) => {
    expect(hasPreviousMonth({ month: "2026-01", importStart })).toBe(compared);
  });
});

describe("formatBarValue", () => {
  it.each([
    [448620, "4.486"],
    [99950, "1.000"],
    [0, "0"],
    [-2500, "+25"],
  ])("writes %i cents as whole reais", (cents, value) => {
    expect(formatBarValue(cents)).toBe(value);
  });
});

describe("overviewPath", () => {
  it("leaves the current month out of the address", () => {
    expect(overviewPath("2026-01", undefined, "2026-01")).toBe("/");
    expect(overviewPath("2025-12", undefined, "2026-01")).toBe("/?month=2025-12");
  });

  it("keeps the type", () => {
    expect(overviewPath("2026-01", "everyday", "2026-01")).toBe("/?type=everyday");
    expect(overviewPath("2025-12", "everyday", "2026-01")).toBe("/?month=2025-12&type=everyday");
  });
});
