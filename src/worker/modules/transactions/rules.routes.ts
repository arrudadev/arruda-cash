import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import type { CategoriesService } from "@worker/modules/categories/categories.service";
import type { Database } from "@worker/platform/database/database";
import { Hono } from "hono";
import { RulesController } from "./rules.controller";
import { RulesRepository } from "./rules.repository";
import { RulesService } from "./rules.service";

interface RulesDependencies {
  database: Database;
  categories: CategoriesService;
}

export function createRulesRoutes({ database, categories }: RulesDependencies) {
  const controller = new RulesController(
    new RulesService(new RulesRepository(database), categories),
  );

  return new Hono<AuthenticatedEnv>()
    .get("/", controller.list)
    .post("/", ...controller.create)
    .post("/preview", ...controller.preview)
    .get("/matching/:id", ...controller.matching)
    .put("/:id", ...controller.update)
    .delete("/:id", ...controller.delete);
}
