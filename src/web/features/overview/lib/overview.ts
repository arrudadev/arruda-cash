import type { Category } from "@/features/categories/lib/categories";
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

export interface Overview {
  hasAny: boolean;
  /** Expenses less refunds, so it is negative when more came back than was spent. */
  spentCents: number;
  /** `null` when nothing counts in the month before. */
  previousSpentCents: number | null;
  count: number;
  categories: CategorySpent[];
  uncategorized: number;
  review: number;
}

export interface ShownOverview extends Overview {
  month: string;
}

export const overviewQueryKey = ["overview"] as const;

export const categoriesAtFirst = 8;

export function monthTitle(month: string) {
  const name = formatMonthName(month);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

export function describeComparison(
  { month, spentCents, previousSpentCents }: ShownOverview,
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
      const category = categories.find(({ id }) => id === total.categoryId);
      // One just created elsewhere may not be among the ones loaded here.
      const name = total.categoryId ? (category?.name ?? "Outra categoria") : "Sem categoria";
      return {
        ...total,
        category,
        name,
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

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

export function describeShare(share: number) {
  return share > 0 && share < 0.005 ? "<1%" : percent.format(share);
}

export function describePending(uncategorized: number, review: number) {
  const transactions = (count: number) => plural(count, "lançamento", "lançamentos");
  if (!uncategorized) {
    return `${transactions(review)} para revisar`;
  }
  const uncategorizedOnes = `${transactions(uncategorized)} sem categoria`;
  return review ? `${uncategorizedOnes} e ${review} para revisar` : uncategorizedOnes;
}

/** Only IDs and enums may go in an address. */
export function transactionsPath(filters: { month: string; category?: string; view?: "review" }) {
  return `/transactions?${new URLSearchParams(filters)}`;
}
