import type { InstallmentsService } from "@worker/modules/transactions/installments.service";
import type { ListedTransaction } from "@worker/modules/transactions/transactions.service";
import { NotFoundError } from "@worker/platform/http/app-error";
import type { Commitment, CommitmentData, CommitmentsRepository } from "./commitments.repository";

export interface MonthCommitments {
  hasAny: boolean;
  items: Commitment[];
  installments: ListedTransaction[];
}

export class CommitmentsService {
  constructor(
    private readonly repository: CommitmentsRepository,
    private readonly installments: InstallmentsService,
  ) {}

  async list(userId: string, month: string): Promise<MonthCommitments> {
    const [hasAny, items, installments] = await Promise.all([
      this.repository.hasAny(userId),
      this.repository.listByMonth(userId, month),
      this.installments.listByMonth(userId, month),
    ]);
    return { hasAny, items: items.sort(byDueDayAndName), installments };
  }

  async create(userId: string, data: CommitmentData) {
    const id = crypto.randomUUID();
    await this.repository.create(userId, id, data);
    return { id };
  }

  async update(userId: string, id: string, data: CommitmentData) {
    if (!(await this.repository.update(userId, id, data))) {
      throw new NotFoundError("Commitment not found");
    }
  }

  async delete(userId: string, id: string) {
    if (!(await this.repository.delete(userId, id))) {
      throw new NotFoundError("Commitment not found");
    }
  }
}

function byDueDayAndName(first: Commitment, second: Commitment) {
  const afterAnyDay = 32;
  return (
    (first.dueDay ?? afterAnyDay) - (second.dueDay ?? afterAnyDay) ||
    first.name.localeCompare(second.name, "pt-BR")
  );
}
