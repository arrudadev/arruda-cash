import { UnauthorizedError } from "@worker/platform/http/app-error";
import type { HttpEnv } from "@worker/platform/http/router";
import { createMiddleware } from "hono/factory";
import type { Auth, Session } from "./auth";

export interface AuthenticatedEnv extends HttpEnv {
  Variables: HttpEnv["Variables"] & Session;
}

export function createRequireSession(auth: Auth) {
  return createMiddleware<AuthenticatedEnv>(async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) {
      throw new UnauthorizedError();
    }

    c.set("user", session.user);
    c.set("userId", session.user.id);
    c.set("session", session.session);
    await next();
  });
}

export type RequireSession = ReturnType<typeof createRequireSession>;
