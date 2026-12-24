import { DrizzleQueryError } from "drizzle-orm";
import type { Logger } from "../logger/logger";
import { ExternalServiceError } from "./external-service-error";

interface FailureContext {
  requestId?: string | undefined;
  userId?: string | undefined;
  code?: string | undefined;
  bankId?: string | undefined;
}

/**
 * The one way to log a failure worth investigating. `source` tells where it comes from, and the level
 * is `warn` when there is nothing for us to fix.
 */
export function logFailure(logger: Logger, error: Error, context: FailureContext = {}) {
  // An application error says what to answer; what caused it says what went wrong. The failure of an
  // outside service stays its own, whatever caused it.
  const wraps = !(error instanceof ExternalServiceError) && error.cause instanceof Error;
  const origin = wraps ? (error.cause as Error) : error;

  if (origin instanceof ExternalServiceError) {
    const { service, kind, status, operation, issues } = origin;
    const level = kind === "unavailable" || kind === "not_found" ? "warn" : "error";
    logger[level](
      { ...context, source: service, kind, status, operation, issues, error },
      "failure",
    );
    return;
  }

  const source = isDatabaseError(error) || isDatabaseError(origin) ? "database" : "app";
  logger.error({ ...context, source, error }, "failure");
}

function isDatabaseError(error: Error) {
  return error instanceof DrizzleQueryError || error.message.startsWith("D1_");
}
