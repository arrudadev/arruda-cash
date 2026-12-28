import type { TransactionsRepository } from "./transactions.repository";

export class CategoryUsageService {
  constructor(private readonly repository: TransactionsRepository) {}

  async countByCategory(userId: string) {
    const counts = await this.repository.countByCategory(userId);
    return new Map(counts.map(({ categoryId, total }) => [categoryId, total]));
  }

  /** The caller checks that both categories belong to the user. */
  move(userId: string, from: string, to: string | null) {
    return this.repository.moveCategory(userId, from, to);
  }
}
