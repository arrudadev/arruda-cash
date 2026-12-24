import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { PluggyClient } from "@worker/modules/pluggy/pluggy.client";
import { PluggyService } from "@worker/modules/pluggy/pluggy.service";
import type { PluggyConfig } from "@worker/platform/config/config";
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
  pluggy: PluggyConfig | undefined;
}

export function createAccountsRoutes({ database, logger, pluggy }: AccountsDependencies) {
  const pluggyService = new PluggyService(
    pluggy && {
      userId: pluggy.ownerUserId,
      client: new PluggyClient({
        ...pluggy,
        // Workers refuses `fetch` when it is called as a method of another object.
        fetch: (input, init) => fetch(input, init),
      }),
    },
    logger,
  );
  const repository = new AccountsRepository(database);
  const controller = new AccountsController(
    new AccountsService(repository, pluggyService),
    new BankSyncService(repository, pluggyService, logger),
  );

  return new Hono<AuthenticatedEnv>()
    .get("/", controller.list)
    .post("/sync", controller.sync)
    .post("/banks", ...controller.addBank)
    .patch("/banks/:id", ...controller.editBank)
    .patch("/:id", ...controller.update);
}
