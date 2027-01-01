import type { CategoriesService } from "@worker/modules/categories/categories.service";
import type { ImportStartRepository } from "./import-start.repository";
import { addMonths } from "./months";
import type { OverviewRepository } from "./overview.repository";
import type { SpendingType } from "./transaction-types";
import { type ListedTransaction, toListedTransaction } from "./transactions.service";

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
  categories: { categoryId: string | null; spentCents: number; previousSpentCents: number }[];
  uncategorized: number;
  review: number;
  /** The month from which the user wants to have transactions. */
  importStart: string | null;
  /** The twelve months up to `until`, the oldest first, without the ones before `importStart` but the open one. */
  months: { month: string; spentCents: number; count: number }[];
  /** Of the month. */
  accounts: { accountId: string; spentCents: number }[];
  /** The biggest expenses of the month, the biggest first. */
  biggest: ListedTransaction[];
}

export const monthsShown = 12;

export interface OverviewQuery {
  month: string;
  until?: string | undefined;
  type?: SpendingType | undefined;
}

export class OverviewService {
  constructor(
    private readonly repository: OverviewRepository,
    private readonly categories: CategoriesService,
    private readonly importStarts: ImportStartRepository,
  ) {}

  async get(userId: string, { month, until = month, type }: OverviewQuery): Promise<Overview> {
    const [commitmentIds, importStart = null] = await Promise.all([
      this.categories.listCommitmentIds(userId),
      this.importStarts.find(userId),
    ]);
    const windowStart = addMonths(until, 1 - monthsShown);
    const historyStart = importStart && importStart > windowStart ? importStart : windowStart;
    // What is before the first month is not whole, so nothing is compared with it.
    const previous = addMonths(month, -1);
    const previousMonth = importStart && previous < importStart ? undefined : previous;
    const { categories, months, accounts, biggest, review, hasAny } = await this.repository.read(
      userId,
      { month, previousMonth, historyStart, until },
      { commitmentIds, type },
    );
    const everyday = categories.map((category) => ({
      categoryId: category.categoryId,
      spentCents: category.everydaySpentCents,
      previousSpentCents: category.everydayPreviousSpentCents,
      count: category.everydayCount,
      previousCount: category.everydayPreviousCount,
    }));
    // What is not everyday spending is a commitment, so it is not asked for.
    const commitments = categories.map((category) => ({
      categoryId: category.categoryId,
      spentCents: category.spentCents - category.everydaySpentCents,
      previousSpentCents: category.previousSpentCents - category.everydayPreviousSpentCents,
      count: category.count - category.everydayCount,
      previousCount: category.previousCount - category.everydayPreviousCount,
    }));
    const listed = type
      ? { everyday, commitments }[type].filter(
          (category) => category.count || category.previousCount,
        )
      : categories;

    return {
      hasAny,
      ...totalsOf(categories),
      everyday: totalsOf(everyday),
      commitments: totalsOf(commitments),
      categories: listed.map(({ categoryId, spentCents, previousSpentCents }) => ({
        categoryId,
        spentCents,
        previousSpentCents,
      })),
      uncategorized: categories.find(({ categoryId }) => categoryId === null)?.count ?? 0,
      review,
      importStart,
      months: Array.from({ length: monthsShown }, (_, index) => addMonths(windowStart, index))
        .filter((shown) => shown >= historyStart || shown === month)
        .map(
          (shown) =>
            months.find((total) => total.month === shown) ?? {
              month: shown,
              spentCents: 0,
              count: 0,
            },
        ),
      accounts,
      biggest: biggest.map(toListedTransaction),
    };
  }
}

// Summed here and not asked for, so that the totals cannot disagree with the categories.
function totalsOf(
  categories: {
    spentCents: number;
    previousSpentCents: number;
    count: number;
    previousCount: number;
  }[],
): Totals {
  return {
    spentCents: sum(categories.map((category) => category.spentCents)),
    previousSpentCents: sum(categories.map((category) => category.previousCount))
      ? sum(categories.map((category) => category.previousSpentCents))
      : null,
    count: sum(categories.map((category) => category.count)),
  };
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}
