import { NotFoundError } from "@worker/platform/http/app-error";
import { CategoryNameTakenError } from "./categories.errors";
import type { CategoriesRepository, Category, CategoryData } from "./categories.repository";

export type CategoryInput = Pick<CategoryData, "name" | "color">;

export class CategoriesService {
  constructor(private readonly repository: CategoriesRepository) {}

  async list(userId: string): Promise<Category[]> {
    const categories = await this.repository.listByUser(userId);
    return categories.sort((first, second) => first.name.localeCompare(second.name, "pt-BR"));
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
    const categories = await this.repository.listByUser(userId);
    if (categories.some((category) => category.id === id)) {
      throw new CategoryNameTakenError();
    }
    throw new NotFoundError("Category not found");
  }

  async delete(userId: string, id: string) {
    if (!(await this.repository.delete(userId, id))) {
      throw new NotFoundError("Category not found");
    }
  }
}

// An accented letter may arrive as one character or as two, and both are the same name.
function toNameKey(name: string) {
  return name.normalize("NFC").toLowerCase();
}
