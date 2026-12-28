import type { TransactionsRepository } from "./transactions.repository";

/** What the transactions know about categories, for the module of categories. */
export class CategoryUsageService {
  constructor(private readonly repository: TransactionsRepository) {}

  async countByCategory(userId: string) {
    const counts = await this.repository.countByCategory(userId);
    return new Map(counts.map(({ categoryId, total }) => [categoryId, total]));
  }

  /** With `null`, they are left without category. The caller checks that both belong to the user. */
  move(userId: string, from: string, to: string | null) {
    return this.repository.moveCategory(userId, from, to);
  }
}
