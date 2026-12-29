import type { CategoryUsageService } from "@worker/modules/transactions/category-usage.service";
import { NotFoundError, ValidationError } from "@worker/platform/http/app-error";
import {
  CategoryInUseError,
  CategoryNameTakenError,
  DestinationNotFoundError,
} from "./categories.errors";
import type { CategoriesRepository, Category, CategoryData } from "./categories.repository";

export type CategoryInput = Pick<CategoryData, "name" | "color">;

export type ListedCategory = Category & { transactionCount: number; ruleCount: number };

export class CategoriesService {
  constructor(
    private readonly repository: CategoriesRepository,
    private readonly usage: CategoryUsageService,
  ) {}

  async list(userId: string): Promise<ListedCategory[]> {
    const [categories, counts] = await Promise.all([
      this.repository.listByUser(userId),
      this.usage.countByCategory(userId),
    ]);
    return categories
      .map((category) => ({
        ...category,
        ...(counts.get(category.id) ?? { transactionCount: 0, ruleCount: 0 }),
      }))
      .sort(byName);
  }

  async listIdsByName(userId: string) {
    const categories = await this.repository.listByUser(userId);
    return categories.sort(byName).map(({ id }) => id);
  }

  async assertExists(userId: string, id: string) {
    if (!(await this.repository.exists(userId, id))) {
      throw new NotFoundError("Category not found");
    }
  }

  async create(userId: string, { name, color }: CategoryInput): Promise<Category> {
    const id = crypto.randomUUID();
    if (!(await this.repository.create(userId, id, { name, color, nameKey: toNameKey(name) }))) {
      throw new CategoryNameTakenError();
    }
    return { id, name, color };
  }

  async update(userId: string, id: string, { name, color }: CategoryInput) {
    if (await this.repository.update(userId, id, { name, color, nameKey: toNameKey(name) })) {
      return;
    }
    await this.assertExists(userId, id);
    throw new CategoryNameTakenError();
  }

  async delete(userId: string, id: string, moveTo?: string | null) {
    await this.assertExists(userId, id);

    if (moveTo === undefined) {
      const counts = await this.usage.countByCategory(userId);
      if (counts.has(id)) {
        throw new CategoryInUseError();
      }
    } else {
      if (moveTo === id) {
        throw new ValidationError([{ path: "moveTo", message: "Must be another category" }]);
      }
      if (moveTo !== null && !(await this.repository.exists(userId, moveTo))) {
        throw new DestinationNotFoundError();
      }
      // Before deleting, so that stopping halfway only needs doing it again.
      await this.usage.move(userId, id, moveTo);
    }

    if (!(await this.repository.delete(userId, id))) {
      throw new NotFoundError("Category not found");
    }
  }
}

function byName(first: Category, second: Category) {
  return first.name.localeCompare(second.name, "pt-BR");
}

// An accented letter may arrive as one character or as two, and both are the same name.
function toNameKey(name: string) {
  return name.normalize("NFC").toLowerCase();
}
