import type { CategoriesService } from "@worker/modules/categories/categories.service";
import { toSearchText } from "./search-text";
import type { SpendingGroup, SpendingListQuery, SpendingRepository } from "./spending.repository";
import { toListedTransaction } from "./transactions.service";

export type SpendingSide = "fixed" | "variable";

export interface SpendingRequest {
  /** As `2026-12`, and so is `to`. */
  from: string;
  to: string;
  accountId?: string | undefined;
  /** The ID of a category, or `none` for what has no category. */
  category?: string | undefined;
  type?: SpendingSide | undefined;
}

export interface SpendingPage extends Pick<SpendingListQuery, "order"> {
  search?: string | undefined;
  page: number;
  pageSize: number;
}

const transactionTypes = { fixed: "commitments", variable: "everyday" } as const;

export class SpendingService {
  constructor(
    private readonly repository: SpendingRepository,
    private readonly categories: CategoriesService,
  ) {}

  firstMonth(userId: string) {
    return this.repository.firstMonth(userId);
  }

  async totals(userId: string, request: SpendingRequest, group: SpendingGroup) {
    const { filter } = await this.filterOf(userId, request);
    return this.repository.totals(userId, filter, group);
  }

  async totalsByType(userId: string, request: SpendingRequest) {
    const { filter, commitmentIds } = await this.filterOf(userId, request);
    return this.repository.totalsByType(userId, filter, commitmentIds);
  }

  async list(
    userId: string,
    request: SpendingRequest,
    { search, order, page, pageSize }: SpendingPage,
  ) {
    const { filter, commitmentIds } = await this.filterOf(userId, request);
    const { items, count, spentCents } = await this.repository.list(userId, filter, commitmentIds, {
      searchText: search ? toSearchText(search) : undefined,
      order,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });

    return {
      items: items.map(({ month, fixed, ...row }) => ({
        ...toListedTransaction(row),
        month,
        type: fixed ? ("fixed" as const) : ("variable" as const),
      })),
      count,
      spentCents,
    };
  }

  private async filterOf(userId: string, { type, ...request }: SpendingRequest) {
    const commitmentIds = await this.categories.listCommitmentIds(userId);
    const typeFilter = type && { type: transactionTypes[type], commitmentIds };
    return { filter: { ...request, typeFilter }, commitmentIds };
  }
}
