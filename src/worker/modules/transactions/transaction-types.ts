export const transactionTypes = [
  "everyday",
  "commitments",
  "installments",
  "no_installments",
] as const;

export type TransactionType = (typeof transactionTypes)[number];

export type SpendingType = Extract<TransactionType, "everyday" | "commitments">;
