import { env } from "cloudflare:workers";
import { CategoriesRepository } from "@worker/modules/categories/categories.repository";
import { createDatabase } from "@worker/platform/database/database";

export async function createCategory(userId: string, name = `Categoria ${crypto.randomUUID()}`) {
  const repository = new CategoriesRepository(createDatabase(env.DB));
  const id = crypto.randomUUID();
  await repository.create(userId, id, { name, nameKey: name.toLowerCase(), color: "blue" });
  return id;
}
