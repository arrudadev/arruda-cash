import type { TransactionsRepository } from "./transactions.repository";
import { type ListedTransaction, toListedTransaction } from "./transactions.service";

export class InstallmentsService {
  constructor(private readonly repository: TransactionsRepository) {}

  /** As the items of the list of transactions, so that the web app opens them in the same panel. */
  async listByMonth(userId: string, month: string): Promise<ListedTransaction[]> {
    const rows = await this.repository.listInstallments(userId, month);
    return rows.map(({ month: _, ...row }) => toListedTransaction(row)).sort(byDateAndName);
  }

  async listByPeriod(userId: string, first: string, last: string) {
    const rows = await this.repository.listInstallments(userId, first, last);
    return rows
      .map(({ month, ...row }) => ({ ...toListedTransaction(row), month }))
      .sort(byDateAndName);
  }

  totalByMonth(userId: string, first: string, last: string) {
    return this.repository.totalInstallments(userId, first, last);
  }
}

function byDateAndName(first: ListedTransaction, second: ListedTransaction) {
  const nameOf = ({ description, ownDescription }: ListedTransaction) =>
    ownDescription ?? description;
  return (
    first.date.localeCompare(second.date) || nameOf(first).localeCompare(nameOf(second), "pt-BR")
  );
}
