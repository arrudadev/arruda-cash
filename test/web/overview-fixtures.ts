import type { Category } from "@/features/categories/lib/categories";
import type { Overview, OverviewType } from "@/features/overview/lib/overview";
import { countedMonth, type Transaction } from "@/features/transactions/lib/transactions";
import { addMonths } from "@/global/lib/dates";
import { isOfType } from "./transactions-fixtures";

interface Asked {
  month: string;
  until?: string;
  type?: OverviewType | undefined;
  categories?: Category[];
}

export function monthOverview(
  all: Transaction[],
  { month, until = month, type, categories = [] }: Asked,
): Overview {
  const countedIn = (of: string) =>
    all.filter((item) => countedMonth(item) === of && !item.needsReview && !item.ignoredReason);
  const everyday = (items: Transaction[]) =>
    items.filter((item) => isOfType(item, "everyday", categories));
  const shown = (items: Transaction[]) => (type ? everyday(items) : items);
  const counted = countedIn(month);
  const current = shown(counted);
  const previous = shown(countedIn(addMonths(month, -1)));
  const everydayPrevious = everyday(countedIn(addMonths(month, -1)));
  const spentIn = (items: Transaction[]) =>
    items.reduce((total, { amountCents }) => total - amountCents, 0);
  const ids = [...new Set([...current, ...previous].map(({ categoryId }) => categoryId))];
  const of = (id: string | null) => (item: Transaction) => item.categoryId === id;

  return {
    hasAny: all.length > 0,
    spentCents: spentIn(counted),
    previousSpentCents: countedIn(addMonths(month, -1)).length
      ? spentIn(countedIn(addMonths(month, -1)))
      : null,
    count: counted.length,
    everyday: {
      spentCents: spentIn(everyday(counted)),
      previousSpentCents: everydayPrevious.length ? spentIn(everydayPrevious) : null,
      count: everyday(counted).length,
    },
    categories: ids.map((categoryId) => ({
      categoryId,
      spentCents: spentIn(current.filter(of(categoryId))),
      previousSpentCents: spentIn(previous.filter(of(categoryId))),
    })),
    uncategorized: counted.filter(of(null)).length,
    review: all.filter(({ needsReview }) => needsReview).length,
    biggest: current
      .filter(({ amountCents }) => amountCents < 0)
      .toSorted((first, second) => first.amountCents - second.amountCents)
      .slice(0, 5),
    accounts: [...new Set(current.map(({ accountId }) => accountId))].map((accountId) => ({
      accountId,
      spentCents: spentIn(current.filter((item) => item.accountId === accountId)),
    })),
    months: Array.from({ length: 12 }, (_, index) => {
      const listed = addMonths(until, index - 11);
      const items = countedIn(listed);
      return { month: listed, spentCents: spentIn(shown(items)), count: items.length };
    }),
  };
}
