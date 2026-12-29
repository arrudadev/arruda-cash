import type { TransactionsRepository } from "./transactions.repository";

export interface Installment {
  id: string;
  /** The one the user gave it, when there is one. */
  description: string;
  date: string;
  /** Positive, as it is always an expense. */
  amountCents: number;
  number: number;
  total: number;
}

export class InstallmentsService {
  constructor(private readonly repository: TransactionsRepository) {}

  async listByMonth(userId: string, month: string): Promise<Installment[]> {
    const rows = await this.repository.listInstallments(userId, month);
    return rows
      .map(({ ownDescription, description, amountCents, ...installment }) => ({
        ...installment,
        description: ownDescription ?? description,
        amountCents: -amountCents,
      }))
      .sort(byDateAndDescription);
  }
}

function byDateAndDescription(first: Installment, second: Installment) {
  return (
    first.date.localeCompare(second.date) ||
    first.description.localeCompare(second.description, "pt-BR")
  );
}
