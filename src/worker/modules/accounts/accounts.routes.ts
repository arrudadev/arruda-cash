import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import type { PluggyService } from "@worker/modules/pluggy/pluggy.service";
import type { Database } from "@worker/platform/database/database";
import type { Logger } from "@worker/platform/logger/logger";
import { Hono } from "hono";
import { AccountsController } from "./accounts.controller";
import { AccountsRepository } from "./accounts.repository";
import { AccountsService } from "./accounts.service";
import { BankSyncService } from "./bank-sync.service";

interface AccountsDependencies {
  database: Database;
  logger: Logger;
  pluggy: PluggyService;
}

export function createAccountsRoutes({ database, logger, pluggy }: AccountsDependencies) {
  const repository = new AccountsRepository(database);
  const controller = new AccountsController(
    new AccountsService(repository, pluggy),
    new BankSyncService(repository, pluggy, logger),
  );

  return new Hono<AuthenticatedEnv>()
    .get("/", controller.list)
    .post("/sync", controller.sync)
    .post("/banks", ...controller.addBank)
    .patch("/banks/:id", ...controller.editBank)
    .patch("/:id", ...controller.update);
}
