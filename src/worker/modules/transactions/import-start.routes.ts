import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import type { Database } from "@worker/platform/database/database";
import { Hono } from "hono";
import { ImportStartController } from "./import-start.controller";
import { ImportStartRepository } from "./import-start.repository";
import { ImportStartService } from "./import-start.service";

export function createImportStartRoutes({ database }: { database: Database }) {
  const controller = new ImportStartController(
    new ImportStartService(new ImportStartRepository(database)),
  );

  return new Hono<AuthenticatedEnv>()
    .get("/", controller.get)
    .get("/preview", ...controller.preview)
    .put("/", ...controller.save);
}
