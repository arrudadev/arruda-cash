export const transactionTypes = [
  "everyday",
  "commitments",
  "installments",
  "no_installments",
] as const;

export type TransactionType = (typeof transactionTypes)[number];

/** The two that split what was spent, so they always add up to everything. */
export type SpendingType = Extract<TransactionType, "everyday" | "commitments">;
