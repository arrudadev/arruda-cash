import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import type { CategoriesService } from "@worker/modules/categories/categories.service";
import type { Database } from "@worker/platform/database/database";
import { Hono } from "hono";
import { OverviewController } from "./overview.controller";
import { OverviewRepository } from "./overview.repository";
import { OverviewService } from "./overview.service";

interface OverviewDependencies {
  database: Database;
  categories: CategoriesService;
}

export function createOverviewRoutes({ database, categories }: OverviewDependencies) {
  const controller = new OverviewController(
    new OverviewService(new OverviewRepository(database), categories),
  );

  return new Hono<AuthenticatedEnv>().get("/", ...controller.get);
}
