import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import type { InstallmentsService } from "@worker/modules/transactions/installments.service";
import type { Database } from "@worker/platform/database/database";
import { Hono } from "hono";
import { CommitmentsController } from "./commitments.controller";
import { CommitmentsRepository } from "./commitments.repository";
import { CommitmentsService } from "./commitments.service";

interface CommitmentsDependencies {
  database: Database;
  installments: InstallmentsService;
}

export function createCommitmentsRoutes({ database, installments }: CommitmentsDependencies) {
  const controller = new CommitmentsController(
    new CommitmentsService(new CommitmentsRepository(database), installments),
  );

  return new Hono<AuthenticatedEnv>()
    .get("/", ...controller.list)
    .get("/months", ...controller.totals)
    .post("/", ...controller.create)
    .patch("/:id", ...controller.update)
    .delete("/:id", ...controller.delete);
}
