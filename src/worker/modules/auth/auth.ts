import type { Config } from "@worker/platform/config/config";
import type { Database } from "@worker/platform/database/database";
import type { Logger } from "@worker/platform/logger/logger";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import * as schema from "./auth.schema";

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
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type Session = Auth["$Infer"]["Session"];
