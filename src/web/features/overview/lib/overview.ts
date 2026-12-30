import {
  type AccountsOverview,
  enabledAccountsByBank,
  findAccount,
  nameOf,
} from "@/features/accounts/lib/accounts";
import type { Category } from "@/features/categories/lib/categories";
import { formatSpent, type Transaction } from "@/features/transactions/lib/transactions";
import { addMonths, currentMonth, formatMonthName } from "@/global/lib/dates";
import { money } from "@/global/lib/money";
import { plural } from "@/global/lib/plural";

export interface CategorySpent {
  /** `null` for what has no category. */
  categoryId: string | null;
  spentCents: number;
  previousSpentCents: number;
}

export interface MonthSpent {
  month: string;
  spentCents: number;
  /** Of the transactions that count. */
  count: number;
}

export interface AccountSpent {
  accountId: string;
  spentCents: number;
}

export interface Overview {
  hasAny: boolean;
  /** Expenses less refunds, so it is negative when more came back than was spent. */
  spentCents: number;
  /** `null` when nothing counts in the month before. */
  previousSpentCents: number | null;
  count: number;
  everyday: { spentCents: number; previousSpentCents: number | null; count: number };
  categories: CategorySpent[];
  uncategorized: number;
  review: number;
  /** The twelve months up to the end of the history, the oldest first. */
  months: MonthSpent[];
  /** Of the month. */
  accounts: AccountSpent[];
  /** The biggest expenses of the month, the biggest first. */
  biggest: Transaction[];
}

export type OverviewType = "everyday";

export interface ShownOverview extends Overview {
  month: string;
  type?: OverviewType | undefined;
}

export const overviewQueryKey = ["overview"] as const;

export const categoriesAtFirst = 8;

export function capitalize(text: string) {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

export function monthTitle(month: string) {
  return capitalize(formatMonthName(month));
}

/**
 * The history ends in the current month, so that its bars do not move when one is clicked, or in the open month
 * when that one is not among its twelve.
 */
export function historyEnd(month: string, today = currentMonth()) {
  return month <= today && month >= addMonths(today, -11) ? today : month;
}

export interface HistoryBar extends MonthSpent {
  /** From 0 to 100, in relation to the biggest month. */
  height: number;
}

export function historyBars(months: MonthSpent[]): HistoryBar[] {
  const first = months.findIndex(({ count }) => count > 0);
  const shown = first < 0 ? [] : months.slice(first);
  const biggest = Math.max(0, ...shown.map(({ spentCents }) => spentCents));

  return shown.map((total) => ({
    ...total,
    height: total.spentCents > 0 ? (total.spentCents / biggest) * 100 : 0,
  }));
}

const wholeReais = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** Without "R$" and cents, which do not fit above a bar, and with the `+` of a refund when more came back. */
export function formatBarValue(cents: number) {
  const value = wholeReais.format(Math.abs(cents) / 100);
  return cents < 0 ? `+${value}` : value;
}

export function describeComparison(
  {
    month,
    spentCents,
    previousSpentCents,
  }: Pick<ShownOverview, "month" | "spentCents" | "previousSpentCents">,
  today = currentMonth(),
) {
  if (previousSpentCents === null || month > today) {
    return undefined;
  }
  const previousMonth = addMonths(month, -1);
  // A month that is not over would always look lower, so it is not said to be more or less.
  if (month === today) {
    return `${monthTitle(previousMonth)} fechou em ${formatSpent(previousSpentCents)}.`;
  }
  const difference = spentCents - previousSpentCents;
  const previous = formatMonthName(previousMonth);
  if (!difference) {
    return `Igual a ${previous}.`;
  }
  const amount = money.format(Math.abs(difference) / 100);
  return `${amount} a ${difference > 0 ? "mais" : "menos"} que em ${previous}.`;
}

// One just created elsewhere may not be among the ones loaded here.
export function categoryName(categoryId: string | null, categories: Category[]) {
  if (!categoryId) {
    return "Sem categoria";
  }
  return categories.find(({ id }) => id === categoryId)?.name ?? "Outra categoria";
}

// One just added elsewhere may not be among the ones loaded here.
export function accountName(accountId: string, overview: AccountsOverview) {
  const account = findAccount(overview, accountId);
  return account ? nameOf(account) : "Outra conta";
}

export interface CategoryRow extends CategorySpent {
  category: Category | undefined;
  name: string;
  /** Of the categories with something spent. `null` when more came back than was spent. */
  share: number | null;
  /** Of the bar, from 0 to 100, in relation to the biggest category. */
  width: number;
}

export function categoryRows(totals: CategorySpent[], categories: Category[]): CategoryRow[] {
  const positive = totals.map(({ spentCents }) => Math.max(spentCents, 0));
  const whole = positive.reduce((sum, cents) => sum + cents, 0);
  const biggest = Math.max(0, ...positive);

  return totals
    .map((total) => {
      return {
        ...total,
        category: categories.find(({ id }) => id === total.categoryId),
        name: categoryName(total.categoryId, categories),
        share: total.spentCents < 0 ? null : total.spentCents / whole || 0,
        width: total.spentCents > 0 ? (total.spentCents / biggest) * 100 : 0,
      };
    })
    .sort(
      (first, second) =>
        second.spentCents - first.spentCents ||
        second.previousSpentCents - first.previousSpentCents ||
        first.name.localeCompare(second.name, "pt-BR"),
    );
}

export interface AccountRow extends AccountSpent {
  name: string;
  /** Whether the list of transactions can be filtered by it, which takes an account that is on. */
  filterable: boolean;
}

export interface AccountGroup {
  label: string;
  spentCents: number;
  rows: AccountRow[];
}

/** The cards and then the other accounts, each from the one with most spent. */
export function accountGroups(totals: AccountSpent[], overview: AccountsOverview): AccountGroup[] {
  const enabled = enabledAccountsByBank(overview.banks).flatMap((bank) => bank.accounts);
  const rows = totals.map((total) => {
    return {
      ...total,
      name: accountName(total.accountId, overview),
      card: findAccount(overview, total.accountId)?.type === "credit_card",
      filterable: enabled.some(({ id }) => id === total.accountId),
    };
  });
  rows.sort(
    (first, second) =>
      second.spentCents - first.spentCents || first.name.localeCompare(second.name, "pt-BR"),
  );

  return [
    { label: "Cartões", rows: rows.filter(({ card }) => card) },
    { label: "Contas", rows: rows.filter(({ card }) => !card) },
  ].flatMap(({ label, rows }) =>
    rows.length
      ? [{ label, rows, spentCents: rows.reduce((sum, row) => sum + row.spentCents, 0) }]
      : [],
  );
}

export type Breakdown = { categoryId: string | null } | { accountId: string };

/** The total of the row, which is nothing when a correction took the row away. */
export function spentIn({ categories, accounts }: Overview, breakdown: Breakdown) {
  const total =
    "accountId" in breakdown
      ? accounts.find(({ accountId }) => accountId === breakdown.accountId)
      : categories.find(({ categoryId }) => categoryId === breakdown.categoryId);
  return total?.spentCents ?? 0;
}

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

export function describeShare(share: number) {
  return share > 0 && share < 0.005 ? "<1%" : percent.format(share);
}

/** What has no category counts and what the bank stopped sending does not, so none is in both. */
export function describePending(uncategorized: number, review: number) {
  const gone = review === 1 ? "não aparece mais no banco" : "não aparecem mais no banco";
  let description = "Sem categoria.";
  if (!uncategorized) {
    description = `${capitalize(gone)}.`;
  } else if (review) {
    description = `${uncategorized} sem categoria e ${review} que ${gone}.`;
  }
  return {
    title: `${plural(uncategorized + review, "lançamento", "lançamentos")} para revisar`,
    description,
  };
}

export function overviewParams(month: string, type?: OverviewType, today = currentMonth()) {
  return new URLSearchParams({ ...(month !== today && { month }), ...(type && { type }) });
}

export function overviewPath(month: string, type?: OverviewType, today = currentMonth()) {
  const params = overviewParams(month, type, today);
  return params.size ? `/?${params}` : "/";
}

/** Only IDs and enums may go in an address. */
export function transactionsPath({
  type,
  ...filters
}: {
  month: string;
  type?: OverviewType | undefined;
  category?: string;
  account?: string;
  view?: "review";
  sort?: "amount";
  order?: "desc";
}) {
  return `/transactions?${new URLSearchParams({ ...filters, ...(type && { type }) })}`;
}
