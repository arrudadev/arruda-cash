import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import type { Database } from "@worker/platform/database/database";
import { Hono } from "hono";
import { TransactionsController } from "./transactions.controller";
import { TransactionsRepository } from "./transactions.repository";
import { TransactionsService } from "./transactions.service";

interface TransactionsDependencies {
  database: Database;
}

export function createTransactionsRoutes({ database }: TransactionsDependencies) {
  const controller = new TransactionsController(
    new TransactionsService(new TransactionsRepository(database)),
  );

  return new Hono<AuthenticatedEnv>()
    .post("/search", ...controller.search)
    .post("/:id/keep", ...controller.keep)
    .delete("/:id", ...controller.remove);
}
