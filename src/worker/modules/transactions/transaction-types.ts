export const transactionTypes = [
  "everyday",
  "commitments",
  "installments",
  "no_installments",
] as const;

export type TransactionType = (typeof transactionTypes)[number];
