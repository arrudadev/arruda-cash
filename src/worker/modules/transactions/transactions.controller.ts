import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { validate } from "@worker/platform/http/validate";
import { createFactory } from "hono/factory";
import { z } from "zod";
import { ignoredReasons } from "./ignored-reasons";
import type { TransactionsService } from "./transactions.service";

const factory = createFactory<AuthenticatedEnv>();

const idParam = z.object({ id: z.uuid() });

const searchSchema = z.object({
  view: z.enum(["all", "review", "ignored"]),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  page: z.int().min(1).max(100_000),
  accountId: z.uuid().optional(),
  category: z.union([z.uuid(), z.literal("none")]).optional(),
  text: z.string().trim().max(100).optional(),
});

const correctionSchema = z.union([
  z.strictObject({ categoryId: z.uuid().nullable() }),
  z.strictObject({ ignoredReason: z.enum(ignoredReasons) }),
]);

export class TransactionsController {
  constructor(private readonly service: TransactionsService) {}

  search = factory.createHandlers(validate("json", searchSchema), async (c) =>
    c.json(await this.service.search(c.var.user.id, c.req.valid("json"))),
  );

  correct = factory.createHandlers(
    validate("param", idParam),
    validate("json", correctionSchema),
    async (c) => {
      await this.service.correct(c.var.user.id, c.req.valid("param").id, c.req.valid("json"));
      return c.body(null, 204);
    },
  );

  keep = factory.createHandlers(validate("param", idParam), async (c) => {
    await this.service.keep(c.var.user.id, c.req.valid("param").id);
    return c.body(null, 204);
  });

  remove = factory.createHandlers(validate("param", idParam), async (c) => {
    await this.service.remove(c.var.user.id, c.req.valid("param").id);
    return c.body(null, 204);
  });
}
