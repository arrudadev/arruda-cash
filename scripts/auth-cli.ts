import { createAuth } from "@worker/modules/auth/auth";
import { createDatabase } from "@worker/platform/database/database";
import { createLogger } from "@worker/platform/logger/logger";

// Only read by the Better Auth CLI to generate the Drizzle schema; it never runs a query.
export const auth = createAuth({
  config: { secret: "schema-generation-only-not-a-real-secret", baseURL: "http://localhost" },
  database: createDatabase({} as D1Database),
  logger: createLogger(),
  fetchClientDocument: fetch,
});
