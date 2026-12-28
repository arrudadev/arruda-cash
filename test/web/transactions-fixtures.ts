import {
  pageSize,
  type Transaction,
  type TransactionResults,
  type TransactionSearch,
} from "@/features/transactions/lib/transactions";

export function transaction(changes: Partial<Transaction> = {}): Transaction {
  return {
    id: "transaction-1",
    date: "2026-01-15",
    description: "Mercado Exemplo",
    amountCents: -34117,
    accountId: "account-2",
    installment: null,
    needsReview: false,
    categoryId: null,
    ignoredReason: null,
    ...changes,
  };
}

export function transactions(count: number, changes: Partial<Transaction> = {}) {
  return Array.from({ length: count }, (_, index) =>
    transaction({ id: `transaction-${index + 1}`, description: `Compra ${index + 1}`, ...changes }),
  );
}

export function search(
  all: Transaction[],
  { view, month, page, accountId, text }: TransactionSearch,
): TransactionResults {
  const filtered = all.filter(
    (item) =>
      (!accountId || item.accountId === accountId) &&
      (!text || item.description.toLowerCase().includes(text.toLowerCase())),
  );
  const ofMonth = filtered.filter((item) => item.date.startsWith(month));
  const toReview = filtered.filter((item) => item.needsReview);
  const shown = view === "review" ? toReview : ofMonth;

  return {
    items: shown.slice((page - 1) * pageSize, page * pageSize),
    total: shown.length,
    counts: { all: ofMonth.length, review: toReview.length },
    hasAny: all.length > 0,
  };
}
