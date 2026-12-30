import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import type { Database } from "@worker/platform/database/database";
import { Hono } from "hono";
import { OverviewController } from "./overview.controller";
import { OverviewRepository } from "./overview.repository";
import { OverviewService } from "./overview.service";

export function createOverviewRoutes({ database }: { database: Database }) {
  const controller = new OverviewController(new OverviewService(new OverviewRepository(database)));

  return new Hono<AuthenticatedEnv>().get("/", ...controller.get);
}
