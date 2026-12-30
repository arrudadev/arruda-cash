import type { CategoryUsageService } from "@worker/modules/transactions/category-usage.service";
import { NotFoundError, ValidationError } from "@worker/platform/http/app-error";
import {
  CategoryInUseError,
  CategoryNameTakenError,
  DestinationNotFoundError,
} from "./categories.errors";
import type { CategoriesRepository, Category, CategoryData } from "./categories.repository";

export type CategoryInput = Pick<CategoryData, "name" | "color" | "commitment">;

export type ListedCategory = Category & { transactionCount: number; ruleCount: number };

// Numbers in a name count as numbers, as in the lists that the web app sorts.
const names = new Intl.Collator("pt-BR", { numeric: true });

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
      .sort((first, second) => first.name.localeCompare(second.name, "pt-BR"));
  }

  async listIdsByName(userId: string) {
    const categories = await this.repository.listByUser(userId);
    // By ID among equal names, so that each page of a sorted list is cut from the same order.
    return categories
      .sort(
        (first, second) =>
          names.compare(first.name, second.name) || first.id.localeCompare(second.id),
      )
      .map(({ id }) => id);
  }

  async listCommitmentIds(userId: string) {
    const categories = await this.repository.listByUser(userId);
    return categories.filter(({ commitment }) => commitment).map(({ id }) => id);
  }

  async assertExists(userId: string, id: string) {
    if (!(await this.repository.exists(userId, id))) {
      throw new NotFoundError("Category not found");
    }
  }

  async create(userId: string, { name, color, commitment = false }: CategoryInput) {
    const id = crypto.randomUUID();
    const data = { name, color, commitment };
    if (!(await this.repository.create(userId, id, { ...data, nameKey: toNameKey(name) }))) {
      throw new CategoryNameTakenError();
    }
    return { id, ...data } satisfies Category;
  }

  async update(userId: string, id: string, input: CategoryInput) {
    if (await this.repository.update(userId, id, { ...input, nameKey: toNameKey(input.name) })) {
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

// An accented letter may arrive as one character or as two, and both are the same name.
function toNameKey(name: string) {
  return name.normalize("NFC").toLowerCase();
}
