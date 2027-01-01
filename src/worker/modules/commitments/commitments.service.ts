import type { InstallmentsService } from "@worker/modules/transactions/installments.service";
import { addMonths, monthsBetween } from "@worker/modules/transactions/months";
import type { ListedTransaction } from "@worker/modules/transactions/transactions.service";
import { NotFoundError } from "@worker/platform/http/app-error";
import type { Commitment, CommitmentData, CommitmentsRepository } from "./commitments.repository";

export interface MonthCommitments {
  hasAny: boolean;
  items: Commitment[];
  installments: ListedTransaction[];
}

export interface CommittedMonth {
  month: string;
  billsCents: number;
  installmentsCents: number;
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

  async totals(userId: string, first: string, last: string): Promise<CommittedMonth[]> {
    const [items, installments] = await Promise.all([
      this.repository.listByPeriod(userId, first, last),
      this.installments.totalByMonth(userId, first, last),
    ]);
    return Array.from({ length: monthsBetween(first, last) + 1 }, (_, index) => {
      const month = addMonths(first, index);
      return {
        month,
        billsCents: items
          .filter((item) => countsIn(item, month))
          .reduce((total, { amountCents }) => total + amountCents, 0),
        installmentsCents: installments.find((total) => total.month === month)?.amountCents ?? 0,
      };
    });
  }

  /** Each month of the list, in two queries whatever their number. */
  async listByMonths(userId: string, months: [string, ...string[]]) {
    const first = months[0];
    const last = months.at(-1) ?? first;
    const [items, installments] = await Promise.all([
      this.repository.listByMonth(userId, first, last),
      this.installments.listByPeriod(userId, first, last),
    ]);
    items.sort(byDueDayAndName);

    return months.map((month) => ({
      month,
      items: items.filter((item) => countsIn(item, month)),
      installments: installments.filter((installment) => installment.month === month),
    }));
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

function countsIn(
  { startMonth, endMonth }: Pick<Commitment, "startMonth" | "endMonth">,
  month: string,
) {
  return startMonth <= month && (!endMonth || endMonth >= month);
}

function byDueDayAndName(first: Commitment, second: Commitment) {
  const afterAnyDay = 32;
  return (
    (first.dueDay ?? afterAnyDay) - (second.dueDay ?? afterAnyDay) ||
    first.name.localeCompare(second.name, "pt-BR")
  );
}
