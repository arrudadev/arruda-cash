import type { Database } from "@worker/platform/database/database";
import { and, eq, gte, isNull, lte, or } from "drizzle-orm";
import { commitment } from "./commitments.schema";

const commitmentColumns = {
  id: commitment.id,
  kind: commitment.kind,
  name: commitment.name,
  amountCents: commitment.amountCents,
  dueDay: commitment.dueDay,
  startMonth: commitment.startMonth,
  endMonth: commitment.endMonth,
};

export type Commitment = Pick<typeof commitment.$inferSelect, keyof typeof commitmentColumns>;
export type CommitmentData = Omit<Commitment, "id">;

export class CommitmentsRepository {
  constructor(private readonly database: Database) {}

  /** The ones that count in the month. */
  listByMonth(userId: string, month: string): Promise<Commitment[]> {
    return this.database
      .select(commitmentColumns)
      .from(commitment)
      .where(
        and(
          eq(commitment.userId, userId),
          lte(commitment.startMonth, month),
          or(isNull(commitment.endMonth), gte(commitment.endMonth, month)),
        ),
      );
  }

  async hasAny(userId: string) {
    const found = await this.database
      .select({ id: commitment.id })
      .from(commitment)
      .where(eq(commitment.userId, userId))
      .limit(1);
    return found.length > 0;
  }

  async create(userId: string, id: string, data: CommitmentData) {
    await this.database.insert(commitment).values({ ...data, id, userId });
  }

  /** `false` when the user has no such commitment. */
  async update(userId: string, id: string, data: CommitmentData) {
    const updated = await this.database
      .update(commitment)
      .set(data)
      .where(and(eq(commitment.id, id), eq(commitment.userId, userId)))
      .returning({ id: commitment.id });
    return updated.length > 0;
  }

  /** `false` when the user has no such commitment. */
  async delete(userId: string, id: string) {
    const deleted = await this.database
      .delete(commitment)
      .where(and(eq(commitment.id, id), eq(commitment.userId, userId)))
      .returning({ id: commitment.id });
    return deleted.length > 0;
  }
}
