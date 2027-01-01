import type { HttpEnv } from "@worker/platform/http/router";
import { Hono } from "hono";
import type { Auth } from "./auth";

export function createAuthRoutes(auth: Auth) {
  return new Hono<HttpEnv>().on(["GET", "POST"], "/*", (c) => auth.handler(c.req.raw));
}

/**
 * Where a client finds out how to sign in. The OAuth specifications put these under `/.well-known`,
 * outside of `/api`, and they are public.
 */
export function createDiscoveryRoutes(auth: Auth) {
  const discover = (c: { req: { raw: Request } }) => auth.handler(c.req.raw);

  return new Hono<HttpEnv>()
    .get("/oauth-authorization-server/api/auth", discover)
    .get("/oauth-protected-resource", discover)
    .get("/oauth-protected-resource/mcp", discover);
}
