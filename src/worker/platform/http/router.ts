import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import type { Logger } from "../logger/logger";
import { AppError, NotFoundError, ValidationError } from "./app-error";
import { noStore, securityHeaders } from "./response-headers";

export interface HttpEnv {
  Variables: { requestId: string };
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
        durationMs: Date.now() - startedAt,
      },
      "request",
    );
  });

  router.notFound((c) => {
    const { code, message, status } = new NotFoundError("Route not found");
    return c.json({ error: { code, message } }, status);
  });

  router.onError((error, c) => {
    if (error instanceof AppError) {
      const issues = error instanceof ValidationError ? { issues: error.issues } : {};
      return c.json(
        { error: { code: error.code, message: error.message, ...issues } },
        error.status,
      );
    }
    if (error instanceof HTTPException) {
      return c.json({ error: { code: "HTTP_ERROR", message: error.message } }, error.status);
    }

    logger.error({ requestId: c.var.requestId, error }, "unhandled error");
    return c.json({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } }, 500);
  });

  return router;
}
