import type { PluggyClient } from "./pluggy.client";

export interface PluggyOwner {
  userId: string;
  client: PluggyClient;
}

export class PluggyService {
  /** `owner` is undefined when the app has no Pluggy credentials. */
  constructor(private readonly owner: PluggyOwner | undefined) {}

  isAvailableTo(userId: string) {
    return this.owner?.userId === userId;
  }
}
