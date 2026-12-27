import type { PluggyConfig } from "@worker/platform/config/config";
import { PluggyClient } from "./pluggy.client";
import { PluggyService } from "./pluggy.service";

export function createPluggyService(config: PluggyConfig | undefined) {
  return new PluggyService(
    config && {
      userId: config.ownerUserId,
      client: new PluggyClient({
        ...config,
        // Workers refuses `fetch` when it is called as a method of another object.
        fetch: (input, init) => fetch(input, init),
      }),
    },
  );
}
