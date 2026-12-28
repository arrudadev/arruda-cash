import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { Hono } from "hono";
import { CategoriesController } from "./categories.controller";
import type { CategoriesService } from "./categories.service";

export function createCategoriesRoutes(service: CategoriesService) {
  const controller = new CategoriesController(service);

  return new Hono<AuthenticatedEnv>()
    .get("/", controller.list)
    .post("/", ...controller.create)
    .patch("/:id", ...controller.update)
    .delete("/:id", ...controller.delete);
}
