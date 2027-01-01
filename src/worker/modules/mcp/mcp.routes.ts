import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { AccountsService } from "@worker/modules/accounts/accounts.service";
import { type Auth, readScope } from "@worker/modules/auth/auth";
import type { CategoriesService } from "@worker/modules/categories/categories.service";
import type { CommitmentsService } from "@worker/modules/commitments/commitments.service";
import type { ImportStartService } from "@worker/modules/transactions/import-start.service";
import { currentMonth } from "@worker/modules/transactions/months";
import type { SpendingService } from "@worker/modules/transactions/spending.service";
import { UnauthorizedError } from "@worker/platform/http/app-error";
import { logFailure } from "@worker/platform/http/log-failure";
import type { HttpEnv } from "@worker/platform/http/router";
import type { Logger } from "@worker/platform/logger/logger";
import { Hono } from "hono";
import { McpContext } from "./mcp.context";
import { McpController } from "./mcp.controller";
import { McpService } from "./mcp.service";
import { McpViewService } from "./mcp-view.service";

interface McpDependencies {
  auth: Auth;
  /** The address of this server, which a token has to be meant for. */
  resource: string;
  logger: Logger;
  spending: SpendingService;
  categories: CategoriesService;
  accounts: AccountsService;
  importStart: ImportStartService;
  commitments: CommitmentsService;
  readView: () => Promise<string>;
}

// The SDK writes a warning for each handler that is created.
const silent = { warn: () => {}, debug: () => {} };

export function createMcpRoutes({
  auth,
  resource,
  logger,
  readView,
  ...services
}: McpDependencies) {
  const dependencies = { ...services, currentMonth };
  const context = new McpContext(dependencies);
  const controller = new McpController(
    new McpService(dependencies, context),
    new McpViewService(dependencies, context),
    readView,
    logger,
  );

  async function serve(request: Request, userId: string, requestId: string) {
    let failed: Error | undefined;
    // Without sessions: each request has its own server, and nothing is kept between them.
    const handler = createMcpHandler(() => controller.createServer(userId, requestId), {
      responseMode: "json",
      maxSubscriptions: 0,
      logger: silent,
      onerror: (error) => {
        failed = error;
      },
    });
    const response = await handler.fetch(request);
    // A `4xx` is a mistake of the client. The message of the SDK may quote the request, so it is left out.
    if (response.status >= 500) {
      const error = new Error(`The MCP server failed with ${failed?.name ?? "no error"}`);
      logFailure(logger, error, { requestId, userId });
    }
    return response;
  }

  // The token is the session: it says who the user is, and nothing else in the request does.
  return new Hono<HttpEnv>().all("/", (c) =>
    requireMcpAuth(
      auth,
      (request, { sub }) => {
        if (!sub) {
          throw new UnauthorizedError();
        }
        c.set("userId", sub);
        return serve(request, sub, c.get("requestId"));
      },
      { resource, requiredScopes: [readScope] },
    )(c.req.raw),
  );
}
