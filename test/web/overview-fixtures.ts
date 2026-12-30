import type { Overview } from "@/features/overview/lib/overview";
import { countedMonth, type Transaction } from "@/features/transactions/lib/transactions";
import { addMonths } from "@/global/lib/dates";

export function monthOverview(all: Transaction[], month: string, until = month): Overview {
  const countedIn = (of: string) =>
    all.filter((item) => countedMonth(item) === of && !item.needsReview && !item.ignoredReason);
  const current = countedIn(month);
  const previous = countedIn(addMonths(month, -1));
  const spentIn = (items: Transaction[]) =>
    items.reduce((total, { amountCents }) => total - amountCents, 0);
  const ids = [...new Set([...current, ...previous].map(({ categoryId }) => categoryId))];
  const of = (id: string | null) => (item: Transaction) => item.categoryId === id;

  return {
    hasAny: all.length > 0,
    spentCents: spentIn(current),
    previousSpentCents: previous.length ? spentIn(previous) : null,
    count: current.length,
    categories: ids.map((categoryId) => ({
      categoryId,
      spentCents: spentIn(current.filter(of(categoryId))),
      previousSpentCents: spentIn(previous.filter(of(categoryId))),
    })),
    uncategorized: current.filter(of(null)).length,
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
      const shown = addMonths(until, index - 11);
      const counted = countedIn(shown);
      return { month: shown, spentCents: spentIn(counted), count: counted.length };
    }),
  };
}
