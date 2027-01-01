import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import type { Config } from "@worker/platform/config/config";
import type { Database } from "@worker/platform/database/database";
import type { Logger } from "@worker/platform/logger/logger";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt } from "better-auth/plugins";
import * as schema from "./auth.schema";
import { createClaudeClientFetch, isClaudeClientDocument } from "./claude.client";

export const readScope = "expenses:read";

/** The address that the user adds to Claude, which is also the audience of the tokens. */
export function mcpResource(baseURL: string) {
  return new URL("/mcp", baseURL).href;
}

// The plugins bring endpoints that the connection of Claude does not use, which stay closed.
const unusedPaths = [
  "/token",
  "/oauth2/register",
  "/oauth2/introspect",
  "/oauth2/userinfo",
  "/oauth2/continue",
  "/oauth2/end-session",
  "/oauth2/end-session/confirm",
  "/oauth2/public-client-prelogin",
  "/oauth2/create-client",
  "/oauth2/get-client",
  "/oauth2/get-clients",
  "/oauth2/update-client",
  "/oauth2/delete-client",
  "/oauth2/client/rotate-secret",
  "/oauth2/client/rotate-keys",
  "/oauth2/get-consent",
  "/oauth2/get-consents",
  "/oauth2/update-consent",
  "/oauth2/delete-consent",
];

interface AuthDependencies {
  config: Config["auth"];
  database: Database;
  logger: Logger;
}

export function createAuth({ config, database, logger }: AuthDependencies) {
  return betterAuth({
    secret: config.secret,
    baseURL: config.baseURL,
    basePath: "/api/auth",
    database: drizzleAdapter(database, { provider: "sqlite", schema }),
    emailAndPassword: { enabled: true, disableSignUp: true },
    // Isolates do not share memory, so the counters have to live in the database.
    rateLimit: { enabled: true, storage: "database" },
    logger: {
      // Better Auth passes request data as extra arguments, so only errors are kept.
      log: (level, message, ...details) =>
        logger[level](
          { source: "auth", error: details.find((detail) => detail instanceof Error) },
          message,
        ),
    },
    // Rethrow failures to the router. Better Auth would print them raw, with the query parameters.
    onAPIError: { throw: true },
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    disabledPaths: unusedPaths,
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        loginPage: "/login",
        consentPage: "/consent",
        resource: mcpResource(config.baseURL),
        scopes: [readScope, "offline_access"],
        grantTypes: ["authorization_code", "refresh_token"],
        clientPrivileges: () => false,
        // Claude is a public client. With `private_key_jwt` on the list it may present another document.
        advertisedMetadata: { token_endpoint_auth_methods_supported: ["none"] },
      }),
      cimd({
        metadataProfile: "mcp-2026-07-28",
        isMetadataDocumentUrlAllowed: isClaudeClientDocument,
        // Workers refuses `fetch` when it is called as a method of another object.
        fetchClientMetadataResource: createClaudeClientFetch(
          (input, init) => fetch(input, init),
          logger,
        ),
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type Session = Auth["$Infer"]["Session"];
