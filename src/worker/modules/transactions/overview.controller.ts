import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import { validate } from "@worker/platform/http/validate";
import { createFactory } from "hono/factory";
import { z } from "zod";
import type { OverviewService } from "./overview.service";

const factory = createFactory<AuthenticatedEnv>();

const overviewQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });

export class OverviewController {
  constructor(private readonly service: OverviewService) {}

  get = factory.createHandlers(validate("query", overviewQuery), async (c) =>
    c.json(await this.service.get(c.var.user.id, c.req.valid("query").month)),
  );
}
