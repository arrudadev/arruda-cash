import { type Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Logger } from "../logger/logger";
import { AppError, NotFoundError, ValidationError } from "./app-error";
import { logFailure } from "./log-failure";
import { noStore, securityHeaders } from "./response-headers";

export interface HttpEnv {
  Variables: {
    requestId: string;
    /** Set once there is a session, for the logs. */
    userId?: string;
    errorCode?: string;
  };
}

export function createRouter({ logger }: { logger: Logger }) {
  const router = new Hono<HttpEnv>();

  router.use(requestId());
  router.use(securityHeaders);
  router.use(noStore);
  router.use(async (c, next) => {
    const startedAt = Date.now();
    await next();
    logger.info(
      {
        requestId: c.var.requestId,
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        userId: c.var.userId,
        code: c.var.errorCode,
        durationMs: Date.now() - startedAt,
      },
      "request",
    );
  });

  router.notFound((c) => {
    const { code, message, status } = new NotFoundError("Route not found");
    return fail(c, status, { code, message });
  });

  router.onError((error, c) => {
    const known = describe(error);
    // What a client did wrong is told by the request line alone.
    if (known.status >= 500) {
      const { requestId, userId } = c.var;
      logFailure(logger, error, { requestId, userId, code: known.body.code });
    }
    return fail(c, known.status, known.body);
  });

  return router;
}

function describe(error: Error) {
  if (error instanceof AppError) {
    const issues = error instanceof ValidationError ? { issues: error.issues } : {};
    return { status: error.status, body: { code: error.code, message: error.message, ...issues } };
  }
  if (error instanceof HTTPException) {
    return { status: error.status, body: { code: "HTTP_ERROR", message: error.message } };
  }
  return {
    status: 500 as const,
    body: { code: "INTERNAL_ERROR", message: "Internal server error" },
  };
}

// The request ID is what finds the failure in the logs.
function fail(
  c: Context<HttpEnv>,
  status: ContentfulStatusCode,
  body: { code: string; message: string },
) {
  c.set("errorCode", body.code);
  return c.json({ error: { ...body, requestId: c.var.requestId } }, status);
}
