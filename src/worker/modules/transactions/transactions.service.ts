import type { AccountsService } from "@worker/modules/accounts/accounts.service";
import type { CategoriesService } from "@worker/modules/categories/categories.service";
import { NotFoundError } from "@worker/platform/http/app-error";
import type { IgnoredReason } from "./ignored-reasons";
import { toSearchText } from "./search-text";
import type { TransactionType } from "./transaction-types";
import type {
  Correction,
  TransactionOrder,
  TransactionQuery,
  TransactionsRepository,
} from "./transactions.repository";

export interface TransactionSearch
  extends Pick<TransactionQuery, "view" | "reviewReason" | "month" | "accountId" | "category"> {
  page: number;
  pageSize: number;
  text?: string | undefined;
  sort?: TransactionSort | undefined;
  type?: TransactionType | undefined;
}

export interface TransactionSort {
  key: TransactionOrder["key"];
  direction: TransactionOrder["direction"];
}

export interface ListedTransaction {
  id: string;
  date: string;
  description: string;
  ownDescription: string | null;
  /** The month the user moved it to, as `2026-12`. */
  ownMonth: string | null;
  amountCents: number;
  accountId: string;
  installment: { number: number; total: number } | null;
  needsReview: boolean;
  categoryId: string | null;
  ignoredReason: IgnoredReason | null;
}

type ListedRow = Awaited<ReturnType<TransactionsRepository["search"]>>["items"][number];

export function toListedTransaction({
  installmentNumber,
  installmentTotal,
  missingSince,
  ...row
}: ListedRow): ListedTransaction {
  return {
    ...row,
    installment:
      installmentNumber !== null && installmentTotal !== null
        ? { number: installmentNumber, total: installmentTotal }
        : null,
    needsReview: missingSince !== null,
  };
}

export interface TransactionList {
  items: ListedTransaction[];
  total: number;
  /** `missing` is what of the review the bank stopped sending, whatever the reason that is asked for. */
  counts: { all: number; review: number; ignored: number; missing: number };
  /** Of everything that `total` counts, in every page: the sum of what is in the totals, and how many are not. */
  found: { spentCents: number; uncounted: number };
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
}

export class TransactionsService {
  constructor(
    private readonly repository: TransactionsRepository,
    private readonly categories: CategoriesService,
    private readonly accounts: AccountsService,
  ) {}

  async search(
    userId: string,
    {
      view,
      reviewReason,
      month,
      page,
      pageSize,
      accountId,
      category,
      type,
      text,
      sort,
    }: TransactionSearch,
  ): Promise<TransactionList> {
    const order = sort && (await this.orderOf(userId, sort));
    const typeFilter = type && {
      type,
      commitmentIds: await this.categories.listCommitmentIds(userId),
    };
    const { items, counts, found, hasAny, monthSummary } = await this.repository.search(userId, {
      view,
      reviewReason,
      month,
      accountId,
      category,
      typeFilter,
      searchText: text && toSearchText(text),
      order,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });

    return {
      items: items.map(toListedTransaction),
      total: counts[view],
      counts,
      found,
      hasAny,
      monthSummary: { month, ...monthSummary },
    };
  }

  private async orderOf(
    userId: string,
    { key, direction }: TransactionSort,
  ): Promise<TransactionOrder> {
    switch (key) {
      case "category":
        return { key, direction, ids: await this.categories.listIdsByName(userId) };
      case "account":
        return { key, direction, ids: await this.accounts.listIdsByName(userId) };
      default:
        return { key, direction };
    }
  }

  async correct(userId: string, id: string, correction: Correction) {
    if ("categoryId" in correction && correction.categoryId !== null) {
      await this.categories.assertExists(userId, correction.categoryId);
    }
    if (!(await this.repository.correct(userId, id, correction))) {
      throw new NotFoundError("Transaction not found");
    }
  }

  async rename(userId: string, id: string, description: string | null) {
    const name = description ? { description, searchText: toSearchText(description) } : null;
    if (!(await this.repository.rename(userId, id, name))) {
      throw new NotFoundError("Transaction not found");
    }
  }

  async purchaseOf(userId: string, id: string) {
    const namesAll = await this.repository.namesPurchase(userId, id);
    if (namesAll === undefined) {
      throw new NotFoundError("Transaction not found");
    }
    return { namesAll };
  }

  async moveToMonth(userId: string, id: string, month: string | null) {
    if (!(await this.repository.moveToMonth(userId, id, month))) {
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
