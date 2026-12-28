import type { PluggyTransaction } from "@worker/modules/pluggy/pluggy.client";
import { describe, expect, it } from "vitest";
import { toTransactionData } from "./import-rules";

function transaction(changes: Partial<PluggyTransaction> = {}): PluggyTransaction {
  return {
    id: "fictional-id",
    type: "DEBIT",
    description: "Loja Fictícia",
    date: new Date("2026-03-10T15:00:00Z"),
    amount: 10,
    operationType: null,
    installment: null,
    ...changes,
  };
}

const dateOf = (changes: Partial<PluggyTransaction>) =>
  toTransactionData("credit_card", transaction(changes))?.date;

describe("toTransactionData", () => {
  it("keeps what identifies and describes the transaction", () => {
    const installment = { number: 2, total: 3, purchaseDate: null };

    expect(toTransactionData("credit_card", transaction({ installment }))).toEqual({
      pluggyTransactionId: "fictional-id",
      date: "2026-03-10",
      occurredAt: new Date("2026-03-10T15:00:00Z"),
      amountCents: -1000,
      description: "Loja Fictícia",
      searchText: "loja ficticia",
      matchText: "loja ficticia",
      installmentNumber: 2,
      installmentTotal: 3,
    });
  });

  describe.each(["checking", "savings"] as const)("in a %s account", (accountType) => {
    it.each<[string, Partial<PluggyTransaction>, number | undefined]>([
      ["leaves out money that comes in", { type: "CREDIT", operationType: "PIX" }, undefined],
      [
        "leaves out a refund, which is also money that comes in",
        { type: "CREDIT", operationType: "ESTORNO" },
        undefined,
      ],
      [
        "leaves out money moved to the user's own reserve",
        { operationType: "TRANSFERENCIA_SALDO_RESERVADO" },
        undefined,
      ],
      ["imports any other money that goes out", { operationType: "PIX" }, -1000],
      ["imports money that goes out without an operation", { operationType: null }, -1000],
      ["imports the payment of a card bill", { description: "Pagamento de fatura" }, -1000],
    ])("%s", (_, changes, amountCents) => {
      expect(toTransactionData(accountType, transaction(changes))?.amountCents).toBe(amountCents);
    });
  });

  describe("in a credit card", () => {
    it.each<[string, Partial<PluggyTransaction>, number | undefined]>([
      ["imports a purchase", {}, -1000],
      ["imports a purchase with a payment in its name", { description: "Pagamento XYZ" }, -1000],
      [
        "leaves out the payment of the bill",
        { type: "CREDIT", operationType: "PAGAMENTO_FATURA" },
        undefined,
      ],
      [
        "leaves out what is described as a payment",
        { type: "CREDIT", description: "PAGAMENTO recebido" },
        undefined,
      ],
      [
        "imports a refund described as a payment",
        { type: "CREDIT", description: "Pagamento estornado", operationType: "ESTORNO" },
        1000,
      ],
      ["imports any other money that comes in as a refund", { type: "CREDIT" }, 1000],
    ])("%s", (_, changes, amountCents) => {
      expect(toTransactionData("credit_card", transaction(changes))?.amountCents).toBe(amountCents);
    });
  });

  it.each([
    ["DEBIT", 10.5, -1050],
    ["DEBIT", -10.5, -1050],
    ["CREDIT", 10.5, 1050],
    ["CREDIT", -10.5, 1050],
    ["DEBIT", 1.15, -115],
    ["DEBIT", 4.35, -435],
  ] as const)("takes the sign of a %s of %d from its type", (type, amount, amountCents) => {
    const data = toTransactionData("credit_card", transaction({ type, amount }));

    expect(data?.amountCents).toBe(amountCents);
  });

  it.each([
    ["midnight in Brazil", "2026-03-10T03:00:00Z", "2026-03-10"],
    ["the last moment of a day in Brazil", "2026-03-10T02:59:59Z", "2026-03-09"],
    ["the last night of the year in Brazil", "2027-01-01T01:00:00Z", "2026-12-31"],
    ["a day of the old daylight saving time", "2018-12-10T02:00:00Z", "2018-12-10"],
  ])("puts %s in the right day", (_, date, day) => {
    expect(dateOf({ date: new Date(date) })).toBe(day);
  });

  it.each([
    ["the first in the month of the purchase", 1, "2026-01-20", "2026-01-20", "2026-01-20"],
    ["the one that came a month late", 2, "2026-01-20", "2026-03-20", "2026-02-20"],
    ["the one that came in the right month", 3, "2026-01-20", "2026-03-20", "2026-03-20"],
    ["the day of the bank, and not of the purchase", 2, "2026-01-20", "2026-02-05", "2026-02-05"],
    ["the day of the purchase, not an earlier one", 1, "2026-01-28", "2026-02-03", "2026-01-28"],
    [
      "an earlier day than the purchase in a later month",
      2,
      "2026-01-30",
      "2026-02-25",
      "2026-02-25",
    ],
    ["the last day of a shorter month", 2, "2026-01-31", "2026-03-31", "2026-02-28"],
    ["the last day of a leap February", 2, "2028-01-31", "2028-03-31", "2028-02-29"],
    ["the next year", 3, "2026-11-10", "2027-02-10", "2027-01-10"],
  ])("dates an installment: %s", (_, number, purchase, sent, day) => {
    const date = new Date(`${sent}T03:00:00Z`);
    const purchaseDate = new Date(`${purchase}T03:00:00Z`);

    expect(dateOf({ date, installment: { number, total: 10, purchaseDate } })).toBe(day);
  });

  it("takes the month of the purchase in Brazil", () => {
    const purchaseDate = new Date("2026-02-01T01:00:00Z");
    const date = new Date("2026-03-10T03:00:00Z");

    expect(dateOf({ date, installment: { number: 2, total: 3, purchaseDate } })).toBe("2026-02-10");
  });

  it("keeps the day of an installment without the date of the purchase", () => {
    const installment = { number: 2, total: 3, purchaseDate: null };

    expect(dateOf({ installment })).toBe("2026-03-10");
  });

  it("does not treat a purchase paid at once as an installment", () => {
    const purchaseDate = new Date("2026-02-28T15:00:00Z");

    expect(
      toTransactionData(
        "credit_card",
        transaction({ installment: { number: 1, total: 1, purchaseDate } }),
      ),
    ).toMatchObject({ date: "2026-03-10", installmentNumber: null, installmentTotal: null });
  });
});
