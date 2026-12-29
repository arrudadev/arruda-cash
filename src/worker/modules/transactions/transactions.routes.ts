import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import type { CategoriesService } from "@worker/modules/categories/categories.service";
import type { Database } from "@worker/platform/database/database";
import { Hono } from "hono";
import { TransactionsController } from "./transactions.controller";
import { TransactionsRepository } from "./transactions.repository";
import { TransactionsService } from "./transactions.service";

interface TransactionsDependencies {
  database: Database;
  categories: CategoriesService;
}

export function createTransactionsRoutes({ database, categories }: TransactionsDependencies) {
  const controller = new TransactionsController(
    new TransactionsService(new TransactionsRepository(database), categories),
  );

  return new Hono<AuthenticatedEnv>()
    .post("/search", ...controller.search)
    .put("/:id/correction", ...controller.correct)
    .put("/:id/description", ...controller.rename)
    .post("/:id/keep", ...controller.keep)
    .delete("/:id", ...controller.remove);
}
