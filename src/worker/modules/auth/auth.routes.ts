import type { HttpEnv } from "@worker/platform/http/router";
import { Hono } from "hono";
import type { Auth } from "./auth";

export function createAuthRoutes(auth: Auth) {
  return new Hono<HttpEnv>().on(["GET", "POST"], "/*", (c) => auth.handler(c.req.raw));
}
