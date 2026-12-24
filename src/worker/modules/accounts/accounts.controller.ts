import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { validate } from "@worker/platform/http/validate";
import type { Context } from "hono";
import { createFactory } from "hono/factory";
import { z } from "zod";
import type { AccountsService } from "./accounts.service";

const factory = createFactory<AuthenticatedEnv>();

const idParam = z.object({ id: z.uuid() });

const accountChoiceSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .max(60)
      .transform((name) => name || null)
      .optional(),
    syncEnabled: z.boolean().optional(),
  })
  .refine(hasChanges, "Nothing to change");

function hasChanges(changes: object) {
  return Object.values(changes).some((value) => value !== undefined);
}

export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  list = async (c: Context<AuthenticatedEnv>) => c.json(await this.accounts.list(c.var.user.id));

  update = factory.createHandlers(
    validate("param", idParam),
    validate("json", accountChoiceSchema),
    async (c) => {
      await this.accounts.update(c.var.user.id, c.req.valid("param").id, c.req.valid("json"));
      return c.body(null, 204);
    },
  );
}
