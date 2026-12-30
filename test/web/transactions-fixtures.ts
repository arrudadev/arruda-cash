import type { Category } from "@/features/categories/lib/categories";
import {
  countedMonth,
  type MonthSummary,
  type Transaction,
  type TransactionResults,
  type TransactionSearch,
  type TransactionType,
} from "@/features/transactions/lib/transactions";

export function transaction(changes: Partial<Transaction> = {}): Transaction {
  return {
    id: "transaction-1",
    date: "2026-01-15",
    description: "Mercado Exemplo",
    ownDescription: null,
    ownMonth: null,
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
  {
    view,
    reviewReason,
    month,
    page,
    pageSize,
    accountId,
    category,
    type,
    text,
    sort,
  }: TransactionSearch,
  categories: Category[] = [],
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
      (!type || isOfType(item, type, categories)) &&
      (!category ||
        (category === "none"
          ? !item.categoryId && !item.ignoredReason
          : item.categoryId === category)),
  );
  const counted = (item: Transaction) => countedMonth(item) === month;
  const ofMonth = categorized.filter((item) => counted(item) && !item.ignoredReason);
  const missing = categorized.filter((item) => item.needsReview);
  const uncategorized = ofMonth.filter((item) => counts(item) && !item.categoryId);
  const toReview = categorized.filter(
    (item) =>
      (reviewReason !== "uncategorized" && missing.includes(item)) ||
      (reviewReason !== "missing" && uncategorized.includes(item)),
  );
  const ignored = matching.filter((item) => counted(item) && item.ignoredReason);
  const inView = { all: ofMonth, review: toReview, ignored }[view];
  // Only by amount: the order is the job of the API, which has its own tests.
  const shown =
    sort?.key === "amount"
      ? inView.toSorted(
          (first, second) =>
            (sort.direction === "desc" ? 1 : -1) * (first.amountCents - second.amountCents),
        )
      : inView;
  const wholeMonth = all.filter(counted);

  const items = shown.slice((page - 1) * pageSize, page * pageSize);

  return {
    items,
    total: shown.length,
    counts: {
      all: ofMonth.length,
      review: toReview.length,
      ignored: ignored.length,
      missing: missing.length,
    },
    found: { spentCents: spentIn(shown), uncounted: shown.filter((item) => !counts(item)).length },
    hasAny: all.length > 0,
    monthSummary: summarize(month, wholeMonth),
  };
}

export function isOfType(item: Transaction, type: TransactionType, categories: Category[]) {
  const installment = !!item.installment;
  const committed =
    installment || categories.some(({ id, commitment }) => commitment && id === item.categoryId);
  return {
    everyday: !committed,
    commitments: committed,
    installments: installment,
    no_installments: !installment,
  }[type];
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
