import type { Logger } from "@worker/platform/logger/logger";
import { type PluggyClient, PluggyError } from "./pluggy.client";
import { PluggyNotConfiguredError, PluggyUnavailableError } from "./pluggy.errors";

export interface PluggyOwner {
  userId: string;
  client: PluggyClient;
}

export class PluggyService {
  /** `owner` is undefined when the app has no Pluggy credentials. */
  constructor(
    private readonly owner: PluggyOwner | undefined,
    private readonly logger: Logger,
  ) {}

  isAvailableTo(userId: string) {
    return this.owner?.userId === userId;
  }

  /** Throws `PluggyNotConfiguredError` for who may not call Pluggy, before any request. */
  assertAvailableTo(userId: string) {
    this.clientFor(userId);
  }

  async connect(userId: string) {
    try {
      return await this.clientFor(userId).connect();
    } catch (error) {
      if (!(error instanceof PluggyError)) {
        throw error;
      }
      this.logger.warn({ userId, kind: error.kind, error }, "Pluggy authentication failed");
      throw new PluggyUnavailableError();
    }
  }

  private clientFor(userId: string) {
    if (this.owner?.userId !== userId) {
      throw new PluggyNotConfiguredError();
    }
    return this.owner.client;
  }
}
