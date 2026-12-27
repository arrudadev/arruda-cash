export type View = "all" | "review";

export interface Transaction {
  id: string;
  date: string;
  description: string;
  /** Negative for an expense, positive for a refund. */
  amountCents: number;
  accountId: string;
  installment: { number: number; total: number } | null;
  needsReview: boolean;
}

export interface TransactionSearch {
  view: View;
  month: string;
  page: number;
  accountId?: string;
  text?: string;
}

export interface TransactionResults {
  items: Transaction[];
  total: number;
  counts: { all: number; review: number };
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
