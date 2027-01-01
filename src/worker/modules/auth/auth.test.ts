import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createRouter } from "@worker/platform/http/router";
import { createPlatform } from "@worker/platform/platform";
import { Hono } from "hono";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuth } from "./auth";
import { createRequireSession } from "./auth.middleware";
import { UserProvisioningService } from "./user-provisioning.service";

const platform = createPlatform(env);
const auth = createAuth({
  config: platform.config.auth,
  database: platform.database,
  logger: platform.logger,
  fetchClientDocument: fetch,
});
const users = new UserProvisioningService(auth);
const app = createApp(platform);

const credentials = { email: "ana@example.com", password: "correct-horse-battery" };

function post(path: string, body: unknown) {
  return app.request(`http://localhost/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  await users.createUser({ name: "Ana", ...credentials });
});

beforeEach(async () => {
  await env.DB.exec("DELETE FROM rate_limit");
});

describe("UserProvisioningService", () => {
  it("rejects an email that is already registered, ignoring case", async () => {
    await expect(
      users.createUser({ name: "Other", ...credentials, email: "ANA@example.com" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("rejects a short password without creating the user", async () => {
    await expect(
      users.createUser({ name: "Bia", email: "bia@example.com", password: "short" }),
    ).rejects.toThrow();

    const row = await env.DB.prepare("SELECT id FROM user WHERE email = ?")
      .bind("bia@example.com")
      .first();
    expect(row).toBeNull();
  });
});

describe("/api/auth", () => {
  it("refuses public sign-up", async () => {
    const response = await post("/sign-up/email", {
      name: "Intruder",
      email: "intruder@example.com",
      password: "long-enough-password",
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "EMAIL_PASSWORD_SIGN_UP_DISABLED" });
  });

  it("rejects a wrong password", async () => {
    const response = await post("/sign-in/email", { ...credentials, password: "wrong-password" });

    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("blocks repeated sign-in attempts", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await post("/sign-in/email", { ...credentials, password: "wrong-password" });
      statuses.push(response.status);
    }

    expect(statuses).toEqual([401, 401, 401, 429]);
  });
});

describe("failures inside Better Auth", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await env.DB.exec("ALTER TABLE account_hidden RENAME TO account");
  });

  it("does not expose the data of the failed query", async () => {
    const lines: string[] = [];
    for (const method of ["debug", "info", "warn", "error", "log"] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => {
        lines.push(args.map(String).join(" "));
      });
    }
    const user = await env.DB.prepare("SELECT id FROM user").first<{ id: string }>();
    await env.DB.exec("ALTER TABLE account RENAME TO account_hidden");

    const response = await post("/sign-in/email", credentials);
    const output = lines.join("\n");

    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("select");
    expect(output).toContain("Failed query");
    expect(output).not.toContain(user?.id);
    expect(output).not.toContain(credentials.email);
    expect(output).not.toContain(credentials.password);
  });
});

describe("API access", () => {
  it("refuses any route outside /api/auth without a session", async () => {
    const response = await app.request("http://localhost/api/anything");

    expect(response.status).toBe(401);
  });

  it("lets a signed-in user through", async () => {
    const signIn = await post("/sign-in/email", credentials);
    const cookie = signIn.headers.get("set-cookie")?.split(";")[0] ?? "";

    const response = await app.request("http://localhost/api/anything", { headers: { cookie } });

    expect(response.status).toBe(404);
  });
});

describe("createRequireSession", () => {
  const protectedApp = createRouter({ logger: platform.logger }).route(
    "/",
    new Hono().get("/me", createRequireSession(auth), (c) => c.json({ email: c.var.user.email })),
  );

  it("rejects requests without a session", async () => {
    const response = await protectedApp.request("/me");

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "UNAUTHORIZED" } });
  });

  it("exposes the signed-in user to the handler", async () => {
    const signIn = await post("/sign-in/email", credentials);
    const cookie = signIn.headers.get("set-cookie")?.split(";")[0] ?? "";

    const response = await protectedApp.request("/me", { headers: { cookie } });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ email: credentials.email });
  });
});
