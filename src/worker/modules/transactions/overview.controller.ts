import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { validate } from "@worker/platform/http/validate";
import { createFactory } from "hono/factory";
import { z } from "zod";
import { monthsBetween } from "./months";
import { monthsShown, type OverviewService } from "./overview.service";

const factory = createFactory<AuthenticatedEnv>();

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

const overviewQuery = z
  .object({
    month,
    // The app left open during a deploy does not send it.
    until: month.optional(),
    type: z.enum(["everyday", "commitments"]).optional(),
  })
  .refine(
    ({ month, until }) => {
      const after = until === undefined ? 0 : monthsBetween(month, until);
      return after >= 0 && after < monthsShown;
    },
    { path: ["until"], message: "Must be the month or one of the 11 after it" },
  );

export class OverviewController {
  constructor(private readonly service: OverviewService) {}

  get = factory.createHandlers(validate("query", overviewQuery), async (c) => {
    return c.json(await this.service.get(c.var.user.id, c.req.valid("query")));
  });
}
