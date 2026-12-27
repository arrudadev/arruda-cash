import { NotFoundError } from "@worker/platform/http/app-error";
import { toSearchText } from "./search-text";
import type { TransactionQuery, TransactionsRepository } from "./transactions.repository";

const pageSize = 25;

export interface TransactionSearch extends Pick<TransactionQuery, "view" | "month" | "accountId"> {
  /** Starts at 1. */
  page: number;
  text?: string | undefined;
}

export interface TransactionList {
  items: {
    id: string;
    date: string;
    description: string;
    amountCents: number;
    accountId: string;
    installment: { number: number; total: number } | null;
    needsReview: boolean;
  }[];
  /** Of the view that was asked for. */
  total: number;
  counts: { all: number; review: number };
  /** Whether the user has any transaction, whatever the filters. */
  hasAny: boolean;
}

export class TransactionsService {
  constructor(private readonly repository: TransactionsRepository) {}

  async search(
    userId: string,
    { view, month, page, accountId, text }: TransactionSearch,
  ): Promise<TransactionList> {
    const { items, counts, hasAny } = await this.repository.search(userId, {
      view,
      month,
      accountId,
      searchText: text && toSearchText(text),
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });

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
    };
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
