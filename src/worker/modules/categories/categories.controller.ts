import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { validate } from "@worker/platform/http/validate";
import type { Context } from "hono";
import { createFactory } from "hono/factory";
import { z } from "zod";
import type { CategoriesService } from "./categories.service";
import { categoryColors } from "./category-colors";

const factory = createFactory<AuthenticatedEnv>();

const idParam = z.object({ id: z.uuid() });

const categorySchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.enum(categoryColors),
  commitment: z.boolean().optional(),
});

const deleteQuery = z.object({
  moveTo: z.union([z.uuid(), z.literal("none")]).optional(),
});

export class CategoriesController {
  constructor(private readonly service: CategoriesService) {}

  list = async (c: Context<AuthenticatedEnv>) => c.json(await this.service.list(c.var.user.id));

  create = factory.createHandlers(validate("json", categorySchema), async (c) =>
    c.json(await this.service.create(c.var.user.id, c.req.valid("json")), 201),
  );

  update = factory.createHandlers(
    validate("param", idParam),
    validate("json", categorySchema),
    async (c) => {
      await this.service.update(c.var.user.id, c.req.valid("param").id, c.req.valid("json"));
      return c.body(null, 204);
    },
  );

  delete = factory.createHandlers(
    validate("param", idParam),
    validate("query", deleteQuery),
    async (c) => {
      const { moveTo } = c.req.valid("query");
      await this.service.delete(
        c.var.user.id,
        c.req.valid("param").id,
        moveTo === "none" ? null : moveTo,
      );
      return c.body(null, 204);
    },
  );
}
