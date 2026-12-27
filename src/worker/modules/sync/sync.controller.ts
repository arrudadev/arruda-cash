import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import type { Context } from "hono";
import type { SyncService } from "./sync.service";

export class SyncController {
  constructor(private readonly service: SyncService) {}

  status = async (c: Context<AuthenticatedEnv>) =>
    c.json(await this.service.getStatus(c.var.user.id));

  start = async (c: Context<AuthenticatedEnv>) =>
    c.json(await this.service.start(c.var.user.id), 202);
}
