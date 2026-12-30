import type { OverviewRepository } from "./overview.repository";

export interface Overview {
  hasAny: boolean;
  /** Expenses less refunds, so it is negative when more came back than was spent. */
  spentCents: number;
  /** `null` when nothing counts in the month before. */
  previousSpentCents: number | null;
  count: number;
  categories: { categoryId: string | null; spentCents: number; previousSpentCents: number }[];
  uncategorized: number;
  review: number;
}

export class OverviewService {
  constructor(private readonly repository: OverviewRepository) {}

  async get(userId: string, month: string): Promise<Overview> {
    const { categories, review, hasAny } = await this.repository.read(
      userId,
      month,
      monthBefore(month),
    );
    // Summed here and not asked for, so that the totals cannot disagree with the categories.
    const previousCount = sum(categories.map((category) => category.previousCount));

    return {
      hasAny,
      spentCents: sum(categories.map((category) => category.spentCents)),
      previousSpentCents: previousCount
        ? sum(categories.map((category) => category.previousSpentCents))
        : null,
      count: sum(categories.map((category) => category.count)),
      categories: categories.map(({ categoryId, spentCents, previousSpentCents }) => ({
        categoryId,
        spentCents,
        previousSpentCents,
      })),
      uncategorized: categories.find(({ categoryId }) => categoryId === null)?.count ?? 0,
      review,
    };
  }
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

function monthBefore(month: string) {
  const [year = 0, number = 0] = month.split("-").map(Number);
  // `Date` counts months from zero, so this is the one before.
  return new Date(Date.UTC(year, number - 2)).toISOString().slice(0, 7);
}
