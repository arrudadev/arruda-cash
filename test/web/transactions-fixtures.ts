import {
  type MonthSummary,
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
    ownDescription: null,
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
  { view, month, page, accountId, category, text }: TransactionSearch,
): TransactionResults {
  const matching = all.filter(
    (item) =>
      (!accountId || item.accountId === accountId) &&
      (!text ||
        [item.description, item.ownDescription].some((description) =>
          description?.toLowerCase().includes(text.toLowerCase()),
        )),
  );
  const categorized = matching.filter(
    (item) =>
      !category ||
      (category === "none"
        ? !item.categoryId && !item.ignoredReason
        : item.categoryId === category),
  );
  const ofMonth = categorized.filter((item) => item.date.startsWith(month));
  const toReview = categorized.filter((item) => item.needsReview);
  const ignored = matching.filter((item) => item.date.startsWith(month) && item.ignoredReason);
  const shown = { all: ofMonth, review: toReview, ignored }[view];
  const wholeMonth = all.filter((item) => item.date.startsWith(month));

  const items = shown.slice((page - 1) * pageSize, page * pageSize);
  const dayTotals = [...new Set(items.map(({ date }) => date))].flatMap((date) => {
    const counted = shown.filter((item) => item.date === date && counts(item));
    return counted.length ? [{ date, spentCents: spentIn(counted) }] : [];
  });

  return {
    items,
    total: shown.length,
    counts: { all: ofMonth.length, review: toReview.length, ignored: ignored.length },
    hasAny: all.length > 0,
    monthSummary: summarize(month, wholeMonth),
    dayTotals,
  };
}

const counts = ({ needsReview, ignoredReason }: Transaction) => !needsReview && !ignoredReason;

function spentIn(items: Transaction[]) {
  return items.filter(counts).reduce((total, { amountCents }) => total - amountCents, 0);
}

function summarize(month: string, items: Transaction[]): MonthSummary {
  const expenses = items.filter((item) => counts(item) && item.amountCents < 0);
  const refunds = items.filter((item) => counts(item) && item.amountCents > 0);
  return {
    month,
    spentCents: spentIn(items),
    expenses: expenses.length,
    refundCents: refunds.reduce((total, { amountCents }) => total + amountCents, 0),
    refunds: refunds.length,
    ignored: items.filter(({ ignoredReason }) => ignoredReason).length,
    review: items.filter(({ needsReview, ignoredReason }) => needsReview && !ignoredReason).length,
  };
}
