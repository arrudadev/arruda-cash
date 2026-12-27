import { createAccountsRoutes } from "./modules/accounts/accounts.routes";
import { createAuth } from "./modules/auth/auth";
import { createRequireSession } from "./modules/auth/auth.middleware";
import { createAuthRoutes } from "./modules/auth/auth.routes";
import { createTransactionsRoutes } from "./modules/transactions/transactions.routes";
import { createRouter } from "./platform/http/router";
import type { Platform } from "./platform/platform";

export function createApp({ config, database, logger }: Platform) {
  const auth = createAuth({ config: config.auth, database, logger });

  const app = createRouter({ logger });
  app.route("/api/auth", createAuthRoutes(auth));

  // Everything mounted after this line needs a session.
  app.use("/api/*", createRequireSession(auth));
  app.route("/api/accounts", createAccountsRoutes({ database, logger, pluggy: config.pluggy }));
  app.route("/api/transactions", createTransactionsRoutes({ database }));

  return app;
}
