import type { Database } from "@worker/platform/database/database";
import { isForeignKeyViolation } from "@worker/platform/database/foreign-key";
import { and, eq, ne, notExists } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { CategoryInUseError } from "./categories.errors";
import { category } from "./categories.schema";

const categoryColumns = {
  id: category.id,
  name: category.name,
  color: category.color,
  commitment: category.commitment,
};

export type Category = Pick<typeof category.$inferSelect, keyof typeof categoryColumns>;
export type CategoryData = Pick<typeof category.$inferSelect, "name" | "nameKey" | "color"> & {
  /** Left as it is when missing, because the app left open during a deploy does not send it. */
  commitment?: boolean | undefined;
};

export class CategoriesRepository {
  constructor(private readonly database: Database) {}

  listByUser(userId: string): Promise<Category[]> {
    return this.database.select(categoryColumns).from(category).where(eq(category.userId, userId));
  }

  async exists(userId: string, id: string) {
    const found = await this.database
      .select({ id: category.id })
      .from(category)
      .where(and(eq(category.id, id), eq(category.userId, userId)))
      .limit(1);
    return found.length > 0;
  }

  /** `false` when the user already has a category with this name. */
  async create(userId: string, id: string, data: CategoryData) {
    const created = await this.database
      .insert(category)
      .values({ ...data, id, userId })
      .onConflictDoNothing({ target: [category.userId, category.nameKey] })
      .returning({ id: category.id });
    return created.length > 0;
  }

  /** `false` when the user has no such category, or has another one with this name. */
  async update(userId: string, id: string, data: CategoryData) {
    const other = alias(category, "other");
    const sameName = this.database
      .select({ id: other.id })
      .from(other)
      .where(and(eq(other.userId, userId), eq(other.nameKey, data.nameKey), ne(other.id, id)));

    const updated = await this.database
      .update(category)
      .set(data)
      .where(and(eq(category.id, id), eq(category.userId, userId), notExists(sameName)))
      .returning({ id: category.id });
    return updated.length > 0;
  }

  async delete(userId: string, id: string) {
    try {
      const deleted = await this.database
        .delete(category)
        .where(and(eq(category.id, id), eq(category.userId, userId)))
        .returning({ id: category.id });
      return deleted.length > 0;
    } catch (error) {
      // A transaction may get the category after the service saw that none had it.
      if (isForeignKeyViolation(error)) {
        throw new CategoryInUseError();
      }
      throw error;
    }
  }
}
