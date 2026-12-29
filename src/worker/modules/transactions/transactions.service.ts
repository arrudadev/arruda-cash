import type { CategoriesService } from "@worker/modules/categories/categories.service";
import { NotFoundError } from "@worker/platform/http/app-error";
import type { IgnoredReason } from "./ignored-reasons";
import { toSearchText } from "./search-text";
import type {
  Correction,
  TransactionQuery,
  TransactionsRepository,
} from "./transactions.repository";

const pageSize = 25;

export interface TransactionSearch
  extends Pick<TransactionQuery, "view" | "month" | "accountId" | "category"> {
  page: number;
  text?: string | undefined;
}

export interface TransactionList {
  items: {
    id: string;
    date: string;
    /** As the bank sends it. */
    description: string;
    ownDescription: string | null;
    amountCents: number;
    accountId: string;
    installment: { number: number; total: number } | null;
    needsReview: boolean;
    categoryId: string | null;
    ignoredReason: IgnoredReason | null;
  }[];
  total: number;
  counts: { all: number; review: number; ignored: number };
  hasAny: boolean;
  monthSummary: {
    month: string;
    /** Expenses less refunds, so it is negative when more came back than was spent. */
    spentCents: number;
    expenses: number;
    refundCents: number;
    refunds: number;
    ignored: number;
    review: number;
  };
  dayTotals: { date: string; spentCents: number }[];
}

export class TransactionsService {
  constructor(
    private readonly repository: TransactionsRepository,
    private readonly categories: CategoriesService,
  ) {}

  async search(
    userId: string,
    { view, month, page, accountId, category, text }: TransactionSearch,
  ): Promise<TransactionList> {
    const { items, counts, hasAny, monthSummary, dayTotals } = await this.repository.search(
      userId,
      {
        view,
        month,
        accountId,
        category,
        searchText: text && toSearchText(text),
        limit: pageSize,
        offset: (page - 1) * pageSize,
      },
    );

    return {
      items: items.map(({ installmentNumber, installmentTotal, missingSince, ...item }) => ({
        ...item,
        installment:
          installmentNumber !== null && installmentTotal !== null
            ? { number: installmentNumber, total: installmentTotal }
            : null,
        needsReview: missingSince !== null,
      })),
      total: counts[view],
      counts,
      hasAny,
      monthSummary: { month, ...monthSummary },
      dayTotals,
    };
  }

  async correct(userId: string, id: string, correction: Correction) {
    if ("categoryId" in correction && correction.categoryId !== null) {
      await this.categories.assertExists(userId, correction.categoryId);
    }
    if (!(await this.repository.correct(userId, id, correction))) {
      throw new NotFoundError("Transaction not found");
    }
  }

  /** `null` or an empty one goes back to the bank description. */
  async rename(userId: string, id: string, description: string | null) {
    const name = description ? { description, searchText: toSearchText(description) } : null;
    if (!(await this.repository.rename(userId, id, name))) {
      throw new NotFoundError("Transaction not found");
    }
  }

  async keep(userId: string, id: string) {
    if (!(await this.repository.keep(userId, id))) {
      throw new NotFoundError("Transaction not found");
    }
  }

  async remove(userId: string, id: string) {
    if (!(await this.repository.remove(userId, id))) {
      throw new NotFoundError("Transaction not found");
    }
  }
}
