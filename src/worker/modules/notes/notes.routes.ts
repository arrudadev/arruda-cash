import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { validate } from "@worker/platform/http/validate";
import type { Platform } from "@worker/platform/platform";
import { Hono } from "hono";
import {
  listQuerySchema,
  NotesController,
  noteSchema,
  searchQuerySchema,
} from "./notes.controller";
import { NotesRepository } from "./notes.repository";
import { NotesService } from "./notes.service";

export function createNotesRoutes({ database, logger }: Pick<Platform, "database" | "logger">) {
  const controller = new NotesController(new NotesService(new NotesRepository(database), logger));

  return new Hono<AuthenticatedEnv>()
    .get("/", validate("query", listQuerySchema), controller.list)
    .get("/search", validate("query", searchQuerySchema), controller.search)
    .post("/", validate("json", noteSchema), controller.create)
    .put("/:id", validate("json", noteSchema), controller.update)
    .delete("/:id", controller.delete);
}
