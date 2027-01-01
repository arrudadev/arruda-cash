import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { monthsBetween } from "@worker/modules/transactions/months";
import { validate } from "@worker/platform/http/validate";
import { createFactory } from "hono/factory";
import { z } from "zod";
import { commitmentKinds } from "./commitment-kinds";
import type { CommitmentsService } from "./commitments.service";

const factory = createFactory<AuthenticatedEnv>();

const idParam = z.object({ id: z.uuid() });

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

const listQuery = z.object({ month });

// The chart shows twelve, and compares the first of them with the one before.
const maxTotalled = 13;

const totalsQuery = z.object({ from: month, until: month }).refine(
  ({ from, until }) => {
    const after = monthsBetween(from, until);
    return after >= 0 && after < maxTotalled;
  },
  { path: ["until"], message: "Must be `from` or one of the 12 months after it" },
);

const commitmentSchema = z
  .object({
    kind: z.enum(commitmentKinds),
    name: z.string().trim().min(1).max(60),
    amountCents: z.int().positive(),
    dueDay: z.int().min(1).max(31).nullable(),
    startMonth: month,
    endMonth: month.nullable(),
  })
  .refine(({ startMonth, endMonth }) => endMonth === null || endMonth >= startMonth, {
    path: ["endMonth"],
    message: "Must not be before the start",
  });

export class CommitmentsController {
  constructor(private readonly service: CommitmentsService) {}

  list = factory.createHandlers(validate("query", listQuery), async (c) =>
    c.json(await this.service.list(c.var.user.id, c.req.valid("query").month)),
  );

  totals = factory.createHandlers(validate("query", totalsQuery), async (c) => {
    const { from, until } = c.req.valid("query");
    return c.json({ months: await this.service.totals(c.var.user.id, from, until) });
  });

  create = factory.createHandlers(validate("json", commitmentSchema), async (c) =>
    c.json(await this.service.create(c.var.user.id, c.req.valid("json")), 201),
  );

  update = factory.createHandlers(
    validate("param", idParam),
    validate("json", commitmentSchema),
    async (c) => {
      await this.service.update(c.var.user.id, c.req.valid("param").id, c.req.valid("json"));
      return c.body(null, 204);
    },
  );

  delete = factory.createHandlers(validate("param", idParam), async (c) => {
    await this.service.delete(c.var.user.id, c.req.valid("param").id);
    return c.body(null, 204);
  });
}
