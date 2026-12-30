import { describe, expect, it } from "vitest";
import { transaction } from "../../../../../test/web/transactions-fixtures";
import {
  describeMonth,
  describeOwnMonth,
  formatAmount,
  formatSpent,
  groupByDay,
  type MonthSummary,
} from "./transactions";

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

describe("describeOwnMonth", () => {
  it.each([
    ["the next one", "2026-03-10", "2026-04", "Conta em abril"],
    ["the one before", "2026-03-10", "2026-02", "Conta em fevereiro"],
    ["one in the next year", "2025-12-29", "2026-01", "Conta em janeiro"],
    ["five months ahead", "2026-03-10", "2026-08", "Conta em agosto"],
    ["half a year ahead", "2026-03-10", "2026-09", "Conta em setembro de 2026"],
    ["half a year behind", "2026-03-10", "2025-09", "Conta em setembro de 2025"],
    ["one far away", "2026-03-10", "2028-03", "Conta em março de 2028"],
    ["the one of the date", "2026-03-10", "2026-03", undefined],
    ["none", "2026-03-10", null, undefined],
  ])("tells %s", (_, date, ownMonth, text) => {
    expect(describeOwnMonth({ date, ownMonth })).toBe(text);
  });
});

describe("formatSpent", () => {
  it.each([
    [67150, "R$ 671,50"],
    [0, "R$ 0,00"],
    [-4117, "+R$ 41,17"],
  ])("shows %i cents spent", (cents, text) => {
    expect(formatSpent(cents).replace(/\s/g, " ")).toBe(text);
  });
});

describe("describeMonth", () => {
  const summary = (changes: Partial<MonthSummary>): MonthSummary => ({
    month: "2026-01",
    spentCents: 0,
    expenses: 0,
    refundCents: 0,
    refunds: 0,
    ignored: 0,
    review: 0,
    ...changes,
  });

  it.each<[Partial<MonthSummary>, string]>([
    [{}, "Nenhum lançamento conta ainda."],
    [{ expenses: 1 }, "1 gasto."],
    [{ expenses: 42 }, "42 gastos."],
    [{ expenses: 1, refunds: 1, refundCents: 500 }, "1 gasto, menos R$ 5,00 de 1 estorno."],
    [
      { expenses: 42, refunds: 2, refundCents: 8617, ignored: 3 },
      "42 gastos, menos R$ 86,17 de 2 estornos. Ficam fora 3 ignorados.",
    ],
    [{ refunds: 2, refundCents: 8617 }, "Nenhum gasto, só R$ 86,17 de 2 estornos."],
    [{ expenses: 2, ignored: 1 }, "2 gastos. Fica fora 1 ignorado."],
    [{ expenses: 2, review: 1 }, "2 gastos. Fica fora 1 a revisar."],
    [{ expenses: 2, review: 3 }, "2 gastos. Ficam fora 3 a revisar."],
    [{ expenses: 2, ignored: 1, review: 1 }, "2 gastos. Ficam fora 1 ignorado e 1 a revisar."],
    [{ ignored: 2 }, "Nenhum lançamento conta ainda. Ficam fora 2 ignorados."],
  ])("says what %o is made of", (changes, text) => {
    expect(describeMonth(summary(changes)).replace(/\s/g, " ")).toBe(text);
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
