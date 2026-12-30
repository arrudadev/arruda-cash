import type { CategoriesService } from "@worker/modules/categories/categories.service";
import { addMonths } from "./months";
import type { OverviewRepository } from "./overview.repository";
import { type ListedTransaction, toListedTransaction } from "./transactions.service";

export interface Overview {
  hasAny: boolean;
  /** Expenses less refunds, so it is negative when more came back than was spent. */
  spentCents: number;
  /** `null` when nothing counts in the month before. */
  previousSpentCents: number | null;
  count: number;
  everyday: { spentCents: number; previousSpentCents: number | null; count: number };
  categories: { categoryId: string | null; spentCents: number; previousSpentCents: number }[];
  uncategorized: number;
  review: number;
  /** The twelve months up to `until`, the oldest first. */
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
  type?: "everyday" | undefined;
}

export class OverviewService {
  constructor(
    private readonly repository: OverviewRepository,
    private readonly categories: CategoriesService,
  ) {}

  async get(userId: string, { month, until = month, type }: OverviewQuery): Promise<Overview> {
    const firstMonth = addMonths(until, 1 - monthsShown);
    const everydayOnly = type === "everyday";
    const { categories, months, accounts, biggest, review, hasAny } = await this.repository.read(
      userId,
      { month, previousMonth: addMonths(month, -1), firstMonth, until },
      { commitmentIds: await this.categories.listCommitmentIds(userId), everydayOnly },
    );
    // Summed here and not asked for, so that the totals cannot disagree with the categories.
    const previousCount = sum(categories.map((category) => category.previousCount));
    const everydayPreviousCount = sum(categories.map((category) => category.everydayPreviousCount));
    const listed = everydayOnly
      ? categories
          .filter((category) => category.everydayCount || category.everydayPreviousCount)
          .map((category) => ({
            categoryId: category.categoryId,
            spentCents: category.everydaySpentCents,
            previousSpentCents: category.everydayPreviousSpentCents,
          }))
      : categories.map(({ categoryId, spentCents, previousSpentCents }) => ({
          categoryId,
          spentCents,
          previousSpentCents,
        }));

    return {
      hasAny,
      spentCents: sum(categories.map((category) => category.spentCents)),
      previousSpentCents: previousCount
        ? sum(categories.map((category) => category.previousSpentCents))
        : null,
      count: sum(categories.map((category) => category.count)),
      everyday: {
        spentCents: sum(categories.map((category) => category.everydaySpentCents)),
        previousSpentCents: everydayPreviousCount
          ? sum(categories.map((category) => category.everydayPreviousSpentCents))
          : null,
        count: sum(categories.map((category) => category.everydayCount)),
      },
      categories: listed,
      uncategorized: categories.find(({ categoryId }) => categoryId === null)?.count ?? 0,
      review,
      months: Array.from({ length: monthsShown }, (_, index) => {
        const shown = addMonths(firstMonth, index);
        return (
          months.find((total) => total.month === shown) ?? {
            month: shown,
            spentCents: 0,
            count: 0,
          }
        );
      }),
      accounts,
      biggest: biggest.map(toListedTransaction),
    };
  }
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}
