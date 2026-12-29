import { NotFoundError } from "@worker/platform/http/app-error";
import type { Commitment, CommitmentData, CommitmentsRepository } from "./commitments.repository";

export interface MonthCommitments {
  /** Whether the user has any commitment, in this month or in another. */
  hasAny: boolean;
  items: Commitment[];
}

export class CommitmentsService {
  constructor(private readonly repository: CommitmentsRepository) {}

  async list(userId: string, month: string): Promise<MonthCommitments> {
    const [hasAny, items] = await Promise.all([
      this.repository.hasAny(userId),
      this.repository.listByMonth(userId, month),
    ]);
    return { hasAny, items: items.sort(byDueDayAndName) };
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

// What has no due day comes after the others.
function byDueDayAndName(first: Commitment, second: Commitment) {
  const afterAnyDay = 32;
  return (
    (first.dueDay ?? afterAnyDay) - (second.dueDay ?? afterAnyDay) ||
    first.name.localeCompare(second.name, "pt-BR")
  );
}
