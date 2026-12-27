import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { Hono } from "hono";
import { SyncController } from "./sync.controller";
import type { SyncService } from "./sync.service";

export function createSyncRoutes(service: SyncService) {
  const controller = new SyncController(service);

  return new Hono<AuthenticatedEnv>().get("/", controller.status).post("/", controller.start);
}
