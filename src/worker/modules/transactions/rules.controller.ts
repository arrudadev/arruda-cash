import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { validate } from "@worker/platform/http/validate";
import type { Context } from "hono";
import { createFactory } from "hono/factory";
import { z } from "zod";
import { ignoredReasons } from "./ignored-reasons";
import type { RulesService } from "./rules.service";
import { toMatchText } from "./search-text";

const factory = createFactory<AuthenticatedEnv>();

const idParam = z.object({ id: z.uuid() });

// One letter or digit would take nearly every transaction.
const text = z
  .string()
  .trim()
  .max(100)
  .refine((value) => toMatchText(value).replaceAll(" ", "").length >= 2);

const ruleSchemaWith = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.union([
    z.strictObject({ text, apply: z.boolean(), categoryId: z.uuid(), ...shape }),
    z.strictObject({ text, apply: z.boolean(), ignoredReason: z.enum(ignoredReasons), ...shape }),
  ]);

const ruleSchema = ruleSchemaWith({});
const newRuleSchema = ruleSchemaWith({ transactionId: z.uuid().optional() });

const previewSchema = z.strictObject({
  text,
  ruleId: z.uuid().optional(),
  transactionId: z.uuid().optional(),
});

export class RulesController {
  constructor(private readonly service: RulesService) {}

  list = async (c: Context<AuthenticatedEnv>) => c.json(await this.service.list(c.var.user.id));

  matching = factory.createHandlers(validate("param", idParam), async (c) =>
    c.json(await this.service.matching(c.var.user.id, c.req.valid("param").id)),
  );

  preview = factory.createHandlers(validate("json", previewSchema), async (c) => {
    const { text, ruleId, transactionId } = c.req.valid("json");
    return c.json(await this.service.preview(c.var.user.id, text, ruleId, transactionId));
  });

  create = factory.createHandlers(validate("json", newRuleSchema), async (c) =>
    c.json(await this.service.create(c.var.user.id, c.req.valid("json")), 201),
  );

  update = factory.createHandlers(
    validate("param", idParam),
    validate("json", ruleSchema),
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
