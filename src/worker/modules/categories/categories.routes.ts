import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import type { Database } from "@worker/platform/database/database";
import { Hono } from "hono";
import { CategoriesController } from "./categories.controller";
import { CategoriesRepository } from "./categories.repository";
import { CategoriesService } from "./categories.service";

interface CategoriesDependencies {
  database: Database;
}

export function createCategoriesRoutes({ database }: CategoriesDependencies) {
  const controller = new CategoriesController(
    new CategoriesService(new CategoriesRepository(database)),
  );

  return new Hono<AuthenticatedEnv>()
    .get("/", controller.list)
    .post("/", ...controller.create)
    .patch("/:id", ...controller.update)
    .delete("/:id", ...controller.delete);
}
