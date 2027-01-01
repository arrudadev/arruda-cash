import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { validate } from "@worker/platform/http/validate";
import type { Context } from "hono";
import { createFactory } from "hono/factory";
import { z } from "zod";
import type { ImportStartService } from "./import-start.service";
import { currentMonth } from "./months";

const factory = createFactory<AuthenticatedEnv>();

const startSchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    // It would delete everything until today.
    .refine((month) => month <= currentMonth(), "Must not be a month to come"),
});

export class ImportStartController {
  constructor(private readonly service: ImportStartService) {}

  get = async (c: Context<AuthenticatedEnv>) => c.json(await this.service.get(c.var.user.id));

  preview = factory.createHandlers(validate("query", startSchema), async (c) =>
    c.json(await this.service.preview(c.var.user.id, c.req.valid("query").month)),
  );

  save = factory.createHandlers(validate("json", startSchema), async (c) =>
    c.json(await this.service.save(c.var.user.id, c.req.valid("json").month)),
  );
}
