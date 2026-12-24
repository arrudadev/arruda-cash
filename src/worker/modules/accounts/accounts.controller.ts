import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { validate } from "@worker/platform/http/validate";
import type { Context } from "hono";
import { createFactory } from "hono/factory";
import { z } from "zod";
import type { AccountsService } from "./accounts.service";
import type { BankSyncService } from "./bank-sync.service";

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

const bankName = z.string().trim().min(1).max(60);
const itemId = z.string().trim().toLowerCase().pipe(z.guid());

const newBankSchema = z.object({ name: bankName, itemId });

const bankEditSchema = z
  .object({
    name: bankName.optional(),
    itemId: itemId.optional(),
    active: z.boolean().optional(),
  })
  .refine(hasChanges, "Nothing to change");

function hasChanges(changes: object) {
  return Object.values(changes).some((value) => value !== undefined);
}

export class AccountsController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly banks: BankSyncService,
  ) {}

  list = async (c: Context<AuthenticatedEnv>) => c.json(await this.accounts.list(c.var.user.id));

  update = factory.createHandlers(
    validate("param", idParam),
    validate("json", accountChoiceSchema),
    async (c) => {
      await this.accounts.update(c.var.user.id, c.req.valid("param").id, c.req.valid("json"));
      return c.body(null, 204);
    },
  );

  sync = async (c: Context<AuthenticatedEnv>) => {
    await this.banks.sync(c.var.user.id);
    return c.json(await this.accounts.list(c.var.user.id));
  };

  addBank = factory.createHandlers(validate("json", newBankSchema), async (c) => {
    await this.banks.addBank(c.var.user.id, c.req.valid("json"));
    return c.json(await this.accounts.list(c.var.user.id), 201);
  });

  editBank = factory.createHandlers(
    validate("param", idParam),
    validate("json", bankEditSchema),
    async (c) => {
      await this.banks.editBank(c.var.user.id, c.req.valid("param").id, c.req.valid("json"));
      return c.json(await this.accounts.list(c.var.user.id));
    },
  );
}
