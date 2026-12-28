export type View = "all" | "review" | "ignored";

export const ignoredReasons = {
  own_transfer: "Entre minhas contas",
  passed_on: "Repasse",
  card_bill: "Pagamento de fatura",
  returned: "Devolvido",
  other: "Outro",
};

export type IgnoredReason = keyof typeof ignoredReasons;

/** A category, or why the transaction does not count. A `null` category takes back both. */
export type Correction = { categoryId: string | null } | { ignoredReason: IgnoredReason };

export interface Transaction {
  id: string;
  date: string;
  description: string;
  /** Negative for an expense, positive for a refund. */
  amountCents: number;
  accountId: string;
  installment: { number: number; total: number } | null;
  needsReview: boolean;
  categoryId: string | null;
  ignoredReason: IgnoredReason | null;
}

export interface TransactionSearch {
  view: View;
  month: string;
  page: number;
  accountId?: string;
  /** An ID, or `none` for what has no category and counts. */
  category?: string;
  text?: string;
}

export interface TransactionResults {
  items: Transaction[];
  total: number;
  counts: { all: number; review: number; ignored: number };
  hasAny: boolean;
}

export const transactionsQueryKey = ["transactions"] as const;

export const pageSize = 25;

export const maxTextLength = 100;

export function pageCount(total: number) {
  return Math.max(1, Math.ceil(total / pageSize));
}

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatAmount(cents: number) {
  const sign = cents < 0 ? "−" : cents > 0 ? "+" : "";
  return `${sign}${money.format(Math.abs(cents) / 100)}`;
}

export function groupByDay(transactions: Transaction[]) {
  const days: { date: string; transactions: Transaction[] }[] = [];
  for (const transaction of transactions) {
    const last = days.at(-1);
    if (last?.date === transaction.date) {
      last.transactions.push(transaction);
    } else {
      days.push({ date: transaction.date, transactions: [transaction] });
    }
  }
  return days;
}
