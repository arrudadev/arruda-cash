import { AccountsRepository } from "./modules/accounts/accounts.repository";
import { createAccountsRoutes } from "./modules/accounts/accounts.routes";
import { AccountsService } from "./modules/accounts/accounts.service";
import { createAuth, mcpResource } from "./modules/auth/auth";
import { createRequireSession } from "./modules/auth/auth.middleware";
import { createAuthRoutes, createDiscoveryRoutes } from "./modules/auth/auth.routes";
import { createClaudeClientFetch } from "./modules/auth/claude.client";
import { CategoriesRepository } from "./modules/categories/categories.repository";
import { createCategoriesRoutes } from "./modules/categories/categories.routes";
import { CategoriesService } from "./modules/categories/categories.service";
import { CommitmentsRepository } from "./modules/commitments/commitments.repository";
import { createCommitmentsRoutes } from "./modules/commitments/commitments.routes";
import { CommitmentsService } from "./modules/commitments/commitments.service";
import { createMcpRoutes } from "./modules/mcp/mcp.routes";
import { createViewReader } from "./modules/mcp/mcp-view.asset";
import { createSyncRoutes } from "./modules/sync/sync.routes";
import { CategoryUsageService } from "./modules/transactions/category-usage.service";
import { ImportStartRepository } from "./modules/transactions/import-start.repository";
import { createImportStartRoutes } from "./modules/transactions/import-start.routes";
import { ImportStartService } from "./modules/transactions/import-start.service";
import { InstallmentsService } from "./modules/transactions/installments.service";
import { createOverviewRoutes } from "./modules/transactions/overview.routes";
import { createRulesRoutes } from "./modules/transactions/rules.routes";
import { SpendingRepository } from "./modules/transactions/spending.repository";
import { SpendingService } from "./modules/transactions/spending.service";
import { TransactionsRepository } from "./modules/transactions/transactions.repository";
import { createTransactionsRoutes } from "./modules/transactions/transactions.routes";
import { createRouter } from "./platform/http/router";
import type { Platform } from "./platform/platform";
import { createPluggyService, createSyncService } from "./queue";

export function createApp(platform: Platform) {
  const { config, database, logger } = platform;
  const auth = createAuth({
    config: config.auth,
    database,
    logger,
    // Workers refuses `fetch` when it is called as a method of another object.
    fetchClientDocument: createClaudeClientFetch((input, init) => fetch(input, init), logger),
  });

  const pluggy = createPluggyService(config.pluggy);
  const categories = new CategoriesService(
    new CategoriesRepository(database),
    new CategoryUsageService(new TransactionsRepository(database)),
  );

  const accounts = new AccountsService(new AccountsRepository(database), pluggy);

  const app = createRouter({ logger });
  app.route("/api/auth", createAuthRoutes(auth));
  app.route("/.well-known", createDiscoveryRoutes(auth));

  // Everything mounted after this line needs a session.
  app.use("/api/*", createRequireSession(auth));
  app.route("/api/accounts", createAccountsRoutes({ database, logger, pluggy }));
  app.route("/api/categories", createCategoriesRoutes(categories));
  const installments = new InstallmentsService(new TransactionsRepository(database));
  app.route("/api/commitments", createCommitmentsRoutes({ database, installments }));
  app.route("/api/import-start", createImportStartRoutes({ database }));
  app.route("/api/overview", createOverviewRoutes({ database, categories }));
  app.route("/api/rules", createRulesRoutes({ database, categories }));
  app.route("/api/sync", createSyncRoutes(createSyncService(platform, pluggy)));
  app.route("/api/transactions", createTransactionsRoutes({ database, categories, accounts }));

  // Not under `/api`: it takes the access token of an application instead of a session.
  app.route(
    "/mcp",
    createMcpRoutes({
      auth,
      resource: mcpResource(config.auth.baseURL),
      logger,
      readView: createViewReader(platform.assets),
      categories,
      accounts,
      spending: new SpendingService(new SpendingRepository(database), categories),
      importStart: new ImportStartService(new ImportStartRepository(database)),
      commitments: new CommitmentsService(new CommitmentsRepository(database), installments),
    }),
  );

  return app;
}
