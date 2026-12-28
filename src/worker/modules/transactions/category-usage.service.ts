import type { TransactionsRepository } from "./transactions.repository";

export class CategoryUsageService {
  constructor(private readonly repository: TransactionsRepository) {}

  /** Only the categories that a transaction or a rule uses. */
  async countByCategory(userId: string) {
    const [transactions, rules] = await this.repository.countByCategory(userId);
    const counts = new Map<string, { transactionCount: number; ruleCount: number }>();
    for (const { categoryId, total } of transactions) {
      counts.set(categoryId, { transactionCount: total, ruleCount: 0 });
    }
    for (const { categoryId, total } of rules) {
      const transactionCount = counts.get(categoryId)?.transactionCount ?? 0;
      counts.set(categoryId, { transactionCount, ruleCount: total });
    }
    return counts;
  }

  /** The caller checks that both categories belong to the user. */
  move(userId: string, from: string, to: string | null) {
    return this.repository.moveCategory(userId, from, to);
  }
}
