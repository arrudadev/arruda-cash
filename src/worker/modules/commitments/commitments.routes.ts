import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import type { Database } from "@worker/platform/database/database";
import { Hono } from "hono";
import { CommitmentsController } from "./commitments.controller";
import { CommitmentsRepository } from "./commitments.repository";
import { CommitmentsService } from "./commitments.service";

export function createCommitmentsRoutes({ database }: { database: Database }) {
  const controller = new CommitmentsController(
    new CommitmentsService(new CommitmentsRepository(database)),
  );

  return new Hono<AuthenticatedEnv>()
    .get("/", ...controller.list)
    .post("/", ...controller.create)
    .patch("/:id", ...controller.update)
    .delete("/:id", ...controller.delete);
}
