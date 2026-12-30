import type { AccountsService } from "@worker/modules/accounts/accounts.service";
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
  accounts: AccountsService;
}

export function createTransactionsRoutes({
  database,
  categories,
  accounts,
}: TransactionsDependencies) {
  const controller = new TransactionsController(
    new TransactionsService(new TransactionsRepository(database), categories, accounts),
  );

  return new Hono<AuthenticatedEnv>()
    .post("/search", ...controller.search)
    .put("/:id/correction", ...controller.correct)
    .put("/:id/description", ...controller.rename)
    .get("/:id/purchase", ...controller.purchase)
    .put("/:id/month", ...controller.moveToMonth)
    .post("/:id/keep", ...controller.keep)
    .delete("/:id", ...controller.remove);
}
