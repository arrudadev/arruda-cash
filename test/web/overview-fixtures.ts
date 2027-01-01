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
  importStart?: string | null;
}

export function monthOverview(
  all: Transaction[],
  { month, until = month, type, categories = [], importStart = null }: Asked,
): Overview {
  const countedIn = (of: string) =>
    all.filter((item) => countedMonth(item) === of && !item.needsReview && !item.ignoredReason);
  const ofType = (items: Transaction[], asked: OverviewType | undefined) =>
    asked ? items.filter((item) => isOfType(item, asked, categories)) : items;
  const previousMonth = addMonths(month, -1);
  const counted = countedIn(month);
  const before = importStart && previousMonth < importStart ? [] : countedIn(previousMonth);
  const current = ofType(counted, type);
  const previous = ofType(before, type);
  const spentIn = (items: Transaction[]) =>
    items.reduce((total, { amountCents }) => total - amountCents, 0);
  const totalsOf = (asked: OverviewType | undefined) => ({
    spentCents: spentIn(ofType(counted, asked)),
    previousSpentCents: ofType(before, asked).length ? spentIn(ofType(before, asked)) : null,
    count: ofType(counted, asked).length,
  });
  const ids = [...new Set([...current, ...previous].map(({ categoryId }) => categoryId))];
  const of = (id: string | null) => (item: Transaction) => item.categoryId === id;

  return {
    hasAny: all.length > 0,
    ...totalsOf(undefined),
    everyday: totalsOf("everyday"),
    commitments: totalsOf("commitments"),
    categories: ids.map((categoryId) => ({
      categoryId,
      spentCents: spentIn(current.filter(of(categoryId))),
      previousSpentCents: spentIn(previous.filter(of(categoryId))),
    })),
    uncategorized: counted.filter(of(null)).length,
    review: all.filter(({ needsReview }) => needsReview).length,
    importStart,
    accounts: [...new Set(current.map(({ accountId }) => accountId))].map((accountId) => ({
      accountId,
      spentCents: spentIn(current.filter((item) => item.accountId === accountId)),
    })),
    months: Array.from({ length: 12 }, (_, index) => addMonths(until, index - 11))
      .filter((listed) => !importStart || listed >= importStart || listed === month)
      .map((listed) => {
        const items = countedIn(listed);
        return { month: listed, spentCents: spentIn(ofType(items, type)), count: items.length };
      }),
  };
}
