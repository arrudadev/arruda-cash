import type { PageSize } from "@/global/hooks/use-page-size";
import { addMonths, formatMonth, formatMonthName } from "@/global/lib/dates";
import { money } from "@/global/lib/money";
import { plural } from "@/global/lib/plural";
import type { Sort, SortOption } from "@/global/lib/sort";

export type View = "all" | "review" | "ignored";

export const ignoredReasons = {
  own_transfer: "Entre minhas contas",
  passed_on: "Repasse",
  card_bill: "Pagamento de fatura",
  returned: "Devolvido",
  other: "Outro",
};

export type IgnoredReason = keyof typeof ignoredReasons;

export const transactionTypes = {
  everyday: "Dia a dia",
  commitments: "Compromissos",
  installments: "Só parcelas",
  no_installments: "Sem parcelas",
};

export type TransactionType = keyof typeof transactionTypes;

export function isTransactionType(value: string | null): value is TransactionType {
  return !!value && Object.hasOwn(transactionTypes, value);
}

export const reviewReasons = {
  missing: "Sumiu do banco",
  uncategorized: "Sem categoria",
};

export type ReviewReason = keyof typeof reviewReasons;

export function isReviewReason(value: string | null): value is ReviewReason {
  return !!value && Object.hasOwn(reviewReasons, value);
}

/** A `null` category takes back both the category and the reason. */
export type Correction = { categoryId: string | null } | { ignoredReason: IgnoredReason };

export interface Transaction {
  id: string;
  date: string;
  description: string;
  ownDescription: string | null;
  /** The month the user moved it to, as `2026-12`. */
  ownMonth: string | null;
  /** Negative for an expense, positive for a refund. */
  amountCents: number;
  accountId: string;
  installment: { number: number; total: number } | null;
  needsReview: boolean;
  categoryId: string | null;
  ignoredReason: IgnoredReason | null;
}

export const sortColumns = {
  date: {
    label: "Data",
    numeric: true,
    labels: { desc: "Mais recentes", asc: "Mais antigos" },
    defaultDirection: "desc",
  },
  description: { label: "Descrição" },
  category: { label: "Categoria" },
  account: { label: "Conta" },
  amount: { label: "Valor", numeric: true, labels: { desc: "Maior valor", asc: "Menor valor" } },
} satisfies Record<string, SortOption>;

export type SortKey = keyof typeof sortColumns;

export interface TransactionSearch {
  view: View;
  reviewReason?: ReviewReason;
  month: string;
  page: number;
  pageSize: PageSize;
  accountId?: string;
  /** An ID, or `none` for what has no category and counts. */
  category?: string;
  type?: TransactionType;
  text?: string;
  /** From the newest to the oldest without one. */
  sort?: Sort<SortKey>;
}

export interface MonthSummary {
  month: string;
  /** Expenses less refunds, so it is negative when more came back than was spent. */
  spentCents: number;
  expenses: number;
  refundCents: number;
  refunds: number;
  ignored: number;
  review: number;
}

/** Of everything listed, in every page: the sum of what is in the totals, and how many are not. */
export interface Found {
  spentCents: number;
  uncounted: number;
}

export interface TransactionResults {
  items: Transaction[];
  total: number;
  /** `missing` is what of the review the bank stopped sending, whatever the reason that is asked for. */
  counts: { all: number; review: number; ignored: number; missing: number };
  found: Found;
  hasAny: boolean;
  monthSummary: MonthSummary;
}

export type NarrowedBy = "search" | "filter";

/** What narrowed the list down, if anything did. Only the account narrows the ignored ones. */
export function narrowedBy({
  view,
  reviewReason,
  text,
  accountId,
  category,
  type,
}: TransactionSearch): NarrowedBy | undefined {
  if (text) {
    return "search";
  }
  const byCorrection = view !== "ignored" && (category || type);
  return accountId || byCorrection || reviewReason ? "filter" : undefined;
}

export const transactionsQueryKey = ["transactions"] as const;

export const maxTextLength = 100;

export const maxDescriptionLength = 100;

export function descriptionOf({ description, ownDescription }: Transaction) {
  return ownDescription ?? description;
}

export function toOwnDescription(typed: string, bankDescription: string) {
  const description = typed.trim();
  return description && description !== bankDescription.trim() ? description : null;
}

const monthOf = (day: string) => day.slice(0, 7);

export function countedMonth({ date, ownMonth }: Pick<Transaction, "date" | "ownMonth">) {
  return ownMonth ?? monthOf(date);
}

export function toOwnMonth(chosen: string, date: string) {
  return chosen === monthOf(date) ? null : chosen;
}

export function describeOwnMonth({ date, ownMonth }: Pick<Transaction, "date" | "ownMonth">) {
  const month = monthOf(date);
  if (!ownMonth || ownMonth === month) {
    return undefined;
  }
  // Half a year away or more, the name alone could be taken for the month of another year.
  const near = ownMonth > addMonths(month, -6) && ownMonth < addMonths(month, 6);
  return `Conta em ${near ? formatMonthName(ownMonth) : formatMonth(ownMonth)}`;
}

export function formatAmount(cents: number) {
  const sign = cents < 0 ? "−" : cents > 0 ? "+" : "";
  return `${sign}${money.format(Math.abs(cents) / 100)}`;
}

export function formatSpent(cents: number) {
  return cents < 0 ? formatAmount(-cents) : money.format(cents / 100);
}

export function describeMonth({ expenses, refunds, refundCents, ignored, review }: MonthSummary) {
  const spent = expenses ? plural(expenses, "gasto", "gastos") : "Nenhum gasto";
  let counted = expenses ? `${spent}.` : "Nenhum lançamento conta ainda.";
  if (refunds) {
    const back = `${money.format(refundCents / 100)} de ${plural(refunds, "estorno", "estornos")}`;
    counted = `${spent}, ${expenses ? "menos" : "só"} ${back}.`;
  }

  const left = [
    ignored && plural(ignored, "ignorado", "ignorados"),
    review && `${review} que não ${review === 1 ? "aparece" : "aparecem"} mais no banco`,
  ].filter(Boolean);
  if (!left.length) {
    return counted;
  }
  return `${counted} ${ignored + review === 1 ? "Fica" : "Ficam"} fora ${left.join(" e ")}.`;
}
