import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { validate } from "@worker/platform/http/validate";
import { createFactory } from "hono/factory";
import { z } from "zod";
import { ignoredReasons } from "./ignored-reasons";
import { transactionTypes } from "./transaction-types";
import type { TransactionsService } from "./transactions.service";

const factory = createFactory<AuthenticatedEnv>();

const idParam = z.object({ id: z.uuid() });

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

const searchSchema = z.object({
  view: z.enum(["all", "review", "ignored"]),
  reviewReason: z.enum(["missing", "uncategorized"]).optional(),
  month,
  page: z.int().min(1).max(100_000),
  // The app left open during a deploy does not send it.
  pageSize: z.literal([25, 50, 100]).default(25),
  accountId: z.uuid().optional(),
  category: z.union([z.uuid(), z.literal("none")]).optional(),
  type: z.enum(transactionTypes).optional(),
  text: z.string().trim().max(100).optional(),
  sort: z
    .strictObject({
      key: z.enum(["date", "description", "category", "account", "amount"]),
      direction: z.enum(["asc", "desc"]),
    })
    .optional(),
});

const correctionSchema = z.union([
  z.strictObject({ categoryId: z.uuid().nullable() }),
  z.strictObject({ ignoredReason: z.enum(ignoredReasons) }),
]);

const descriptionSchema = z.strictObject({
  description: z.string().trim().max(100).nullable(),
});

const ownMonthSchema = z.strictObject({ month: month.nullable() });

export class TransactionsController {
  constructor(private readonly service: TransactionsService) {}

  search = factory.createHandlers(validate("json", searchSchema), async (c) => {
    const results = await this.service.search(c.var.user.id, c.req.valid("json"));
    // The app left open during a deploy still reads it, and breaks without a list.
    return c.json({ ...results, dayTotals: [] });
  });

  correct = factory.createHandlers(
    validate("param", idParam),
    validate("json", correctionSchema),
    async (c) => {
      await this.service.correct(c.var.user.id, c.req.valid("param").id, c.req.valid("json"));
      return c.body(null, 204);
    },
  );

  rename = factory.createHandlers(
    validate("param", idParam),
    validate("json", descriptionSchema),
    async (c) => {
      const { description } = c.req.valid("json");
      await this.service.rename(c.var.user.id, c.req.valid("param").id, description);
      return c.body(null, 204);
    },
  );

  purchase = factory.createHandlers(validate("param", idParam), async (c) =>
    c.json(await this.service.purchaseOf(c.var.user.id, c.req.valid("param").id)),
  );

  moveToMonth = factory.createHandlers(
    validate("param", idParam),
    validate("json", ownMonthSchema),
    async (c) => {
      const { month } = c.req.valid("json");
      await this.service.moveToMonth(c.var.user.id, c.req.valid("param").id, month);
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
