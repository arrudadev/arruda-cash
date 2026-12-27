import { createAccountsRoutes } from "./modules/accounts/accounts.routes";
import { createAuth } from "./modules/auth/auth";
import { createRequireSession } from "./modules/auth/auth.middleware";
import { createAuthRoutes } from "./modules/auth/auth.routes";
import { createPluggyService } from "./modules/pluggy/create-pluggy-service";
import { createSyncRoutes } from "./modules/sync/sync.routes";
import { createTransactionsRoutes } from "./modules/transactions/transactions.routes";
import { createRouter } from "./platform/http/router";
import type { Platform } from "./platform/platform";
import { createSyncService } from "./queue";

export function createApp(platform: Platform) {
  const { config, database, logger } = platform;
  const auth = createAuth({ config: config.auth, database, logger });

  const pluggy = createPluggyService(config.pluggy);

  const app = createRouter({ logger });
  app.route("/api/auth", createAuthRoutes(auth));

  // Everything mounted after this line needs a session.
  app.use("/api/*", createRequireSession(auth));
  app.route("/api/accounts", createAccountsRoutes({ database, logger, pluggy }));
  app.route("/api/sync", createSyncRoutes(createSyncService(platform, pluggy)));
  app.route("/api/transactions", createTransactionsRoutes({ database }));

  return app;
}
