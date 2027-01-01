import {
  type AccountsOverview,
  type AccountType,
  enabledAccountsByBank,
  findAccount,
  nameOf,
} from "@/features/accounts/lib/accounts";
import type { Category } from "@/features/categories/lib/categories";
import type { CommittedMonth } from "@/features/commitments/lib/commitments";
import { formatSpent } from "@/features/transactions/lib/transactions";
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

export interface Totals {
  /** Expenses less refunds, so it is negative when more came back than was spent. */
  spentCents: number;
  /** `null` when nothing counts in the month before. */
  previousSpentCents: number | null;
  count: number;
}

export interface Overview extends Totals {
  hasAny: boolean;
  everyday: Totals;
  commitments: Totals;
  categories: CategorySpent[];
  uncategorized: number;
  review: number;
  importStart: string | null;
  /** The twelve months up to the end of the history, the oldest first. */
  months: MonthSpent[];
  /** Of the month. */
  accounts: AccountSpent[];
}

const types = {
  commitments: { title: "Gastos fixos", only: "só fixos" },
  everyday: { title: "Gastos variáveis", only: "só variáveis" },
};

export type OverviewType = keyof typeof types;

export function isOverviewType(value: string | null): value is OverviewType {
  return !!value && Object.hasOwn(types, value);
}

export function spentTitle(type: OverviewType | undefined) {
  return type ? types[type].title : "Gastos";
}

export function filteredTitle(title: string, type: OverviewType | undefined) {
  return type ? `${title} · ${types[type].only}` : title;
}

/** Nothing is compared with a month from before the first one, which is not whole. */
export function hasPreviousMonth({
  month,
  importStart,
}: Pick<ShownOverview, "month" | "importStart">) {
  return !importStart || addMonths(month, -1) >= importStart;
}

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

/**
 * The empty months before the first one with something are left out, unless one of them is the open month.
 */
export function historyBars(months: MonthSpent[], open: string) {
  const first = months.findIndex(({ month, count }) => count > 0 || month === open);
  return first < 0 ? [] : months.slice(first);
}

export function barHeights(cents: number[]) {
  const biggest = Math.max(0, ...cents);
  return cents.map((value) => (value > 0 ? (value / biggest) * 100 : 0));
}

export const historyViews = { spent: "Gastos", commitments: "Compromissos" };

export type HistoryView = keyof typeof historyViews;

/**
 * The twelve months of the chart of commitments, from the one before the current one, or before the open one when it
 * is not among them. `from` is where to ask from.
 */
export function commitmentsPeriod(
  month: string,
  importStart: string | null,
  today = currentMonth(),
) {
  const fromToday = addMonths(today, -1);
  const isAmong = month >= fromToday && month <= addMonths(fromToday, 11);
  const wanted = isAmong ? fromToday : addMonths(month, -1);
  const first = importStart && wanted < importStart ? importStart : wanted;
  return {
    first,
    // The one before the first is asked for too, to compare the first with it.
    from: first === importStart ? first : addMonths(first, -1),
    until: addMonths(first, 11),
  };
}

/** The open month is always there, also when it is from before the first one. */
export function committedBars(
  months: CommittedMonth[],
  first: string,
  open: CommittedMonth | undefined,
) {
  const shown = months.filter(({ month }) => month >= first);
  return open && open.month < first ? [open, ...shown.slice(0, -1)] : shown;
}

export function committedCents({ billsCents, installmentsCents }: CommittedMonth) {
  return billsCents + installmentsCents;
}

/** Estimates are known ahead, so any month is compared with the one before, when it is among `months`. */
export function describeCommittedMonth(months: CommittedMonth[], open: CommittedMonth) {
  const cents = committedCents(open);
  const committed = `Em ${formatMonthName(open.month)}: ${money.format(cents / 100)}`;
  const previous = months.find(({ month }) => month === addMonths(open.month, -1));
  return previous
    ? `${committed}, ${describeDifference(cents, committedCents(previous), open.month)}.`
    : `${committed}.`;
}

const wholeReais = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** Without "R$" and cents, which do not fit above a bar, and with the `+` of a refund when more came back. */
export function formatBarValue(cents: number) {
  const value = wholeReais.format(Math.abs(cents) / 100);
  return cents < 0 ? `+${value}` : value;
}

/** Without the capital letter and the period, to end a sentence. */
export function describeDifference(cents: number, previousCents: number, month: string) {
  const difference = cents - previousCents;
  const previous = formatMonthName(addMonths(month, -1));
  if (!difference) {
    return `igual a ${previous}`;
  }
  const amount = money.format(Math.abs(difference) / 100);
  return `${amount} a ${difference > 0 ? "mais" : "menos"} que em ${previous}`;
}

type Compared = Pick<ShownOverview, "month" | "spentCents" | "previousSpentCents">;

export function describeComparison(
  { month, spentCents, previousSpentCents }: Compared,
  today = currentMonth(),
) {
  if (previousSpentCents === null || month > today) {
    return undefined;
  }
  // A month that is not over would always look lower, so it is not said to be more or less.
  if (month === today) {
    return `${monthTitle(addMonths(month, -1))} fechou em ${formatSpent(previousSpentCents)}.`;
  }
  return `${capitalize(describeDifference(spentCents, previousSpentCents, month))}.`;
}

export function describeSpentMonth(compared: Compared, today = currentMonth()) {
  const { month, spentCents, previousSpentCents } = compared;
  const spent = `Em ${formatMonthName(month)}: ${formatSpent(spentCents)}`;
  if (previousSpentCents !== null && month < today) {
    return `${spent}, ${describeDifference(spentCents, previousSpentCents, month)}.`;
  }
  const comparison = describeComparison(compared, today);
  return comparison ? `${spent}. ${comparison}` : `${spent}.`;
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

export interface Share {
  /** Of what has something spent. `null` when more came back than was spent. */
  share: number | null;
  /** Of the bar, from 0 to 100, in relation to the biggest. */
  width: number;
}

function withShares<Item extends { spentCents: number }>(items: Item[]): (Item & Share)[] {
  const positive = items.map(({ spentCents }) => Math.max(spentCents, 0));
  const whole = positive.reduce((sum, cents) => sum + cents, 0);
  const widths = barHeights(positive);

  return items.map((item, index) => ({
    ...item,
    share: item.spentCents < 0 ? null : item.spentCents / whole || 0,
    width: widths[index] ?? 0,
  }));
}

export interface CategoryRow extends CategorySpent, Share {
  category: Category | undefined;
  name: string;
}

export function categoryRows(totals: CategorySpent[], categories: Category[]): CategoryRow[] {
  return withShares(totals)
    .map((total) => ({
      ...total,
      category: categories.find(({ id }) => id === total.categoryId),
      name: categoryName(total.categoryId, categories),
    }))
    .sort(
      (first, second) =>
        second.spentCents - first.spentCents ||
        second.previousSpentCents - first.previousSpentCents ||
        first.name.localeCompare(second.name, "pt-BR"),
    );
}

export const accountKinds = { all: "Tudo", accounts: "Contas", cards: "Cartões" };

export type AccountKind = keyof typeof accountKinds;

export interface AccountRow extends AccountSpent, Share {
  name: string;
  /** `undefined` for one just added elsewhere. */
  type: AccountType | undefined;
  /** Whether the list of transactions can be filtered by it, which takes an account that is on. */
  filterable: boolean;
}

/**
 * Every account that is on, also with nothing, so that the start of a month hides none. One that is off is there
 * only with something in the month.
 */
export function accountRows(totals: AccountSpent[], overview: AccountsOverview, kind: AccountKind) {
  const enabled = enabledAccountsByBank(overview.banks)
    .flatMap((bank) => bank.accounts)
    .map(({ id }) => id);
  const ids = new Set([...enabled, ...totals.map(({ accountId }) => accountId)]);
  const listed = [...ids]
    .map((accountId) => ({
      accountId,
      spentCents: totals.find((total) => total.accountId === accountId)?.spentCents ?? 0,
      name: accountName(accountId, overview),
      type: findAccount(overview, accountId)?.type,
      filterable: enabled.includes(accountId),
    }))
    .filter(({ type }) => kind === "all" || (type === "credit_card") === (kind === "cards"))
    .sort(
      (first, second) =>
        second.spentCents - first.spentCents || first.name.localeCompare(second.name, "pt-BR"),
    );

  return {
    rows: withShares(listed),
    spentCents: listed.reduce((sum, row) => sum + row.spentCents, 0),
  };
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
