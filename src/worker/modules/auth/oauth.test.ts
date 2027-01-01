import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createPlatform } from "@worker/platform/platform";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  authorizationQuery,
  claude,
  connectClaude,
  requestToken,
  stubClaudeDocument,
  type Tokens,
  verifier,
} from "../../../../test/worker/connect-claude";
import { type Person, signIn } from "../../../../test/worker/sign-in";

const app = createApp(createPlatform(env));

let ana: Person;
let fetchDocument: ReturnType<typeof stubClaudeDocument>;

beforeAll(async () => {
  fetchDocument = stubClaudeDocument();
  ana = await signIn("ana@example.com");
});

const claimsOf = (token: string) =>
  JSON.parse(atob((token.split(".")[1] ?? "").replaceAll("-", "+").replaceAll("_", "/")));

const request = (path: string, init?: RequestInit) => app.request(`http://localhost${path}`, init);

async function authorize(overrides: Record<string, string> = {}, cookie?: string) {
  const response = await request(
    `/api/auth/oauth2/authorize?${await authorizationQuery(overrides)}`,
    { headers: { accept: "text/html", ...(cookie && { cookie }) } },
  );
  const location = response.headers.get("location");
  return {
    response,
    location: location === null ? null : new URL(location, "http://localhost"),
  };
}

describe("discovery", () => {
  it.each(["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"])(
    "tells at %s where the server of the tokens is",
    async (path) => {
      const response = await request(path);

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({
        resource: "http://localhost/mcp",
        authorization_servers: ["http://localhost/api/auth"],
        scopes_supported: ["expenses:read"],
      });
    },
  );

  it("offers only a public client that publishes its own document", async () => {
    const response = await request("/.well-known/oauth-authorization-server/api/auth");
    const metadata = await response.json();

    expect(metadata).toMatchObject({
      client_id_metadata_document_supported: true,
      token_endpoint_auth_methods_supported: ["none"],
      code_challenge_methods_supported: ["S256"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      scopes_supported: ["expenses:read", "offline_access"],
    });
    expect(metadata).not.toHaveProperty("registration_endpoint");
  });

  it.each([
    "/api/auth/token",
    "/api/auth/oauth2/register",
    "/api/auth/oauth2/introspect",
    "/api/auth/oauth2/userinfo",
    "/api/auth/oauth2/create-client",
    "/api/auth/oauth2/get-clients",
    "/api/auth/oauth2/get-consents",
    "/api/auth/oauth2/end-session",
    "/api/auth/admin/oauth2/create-client",
    "/.well-known/openid-configuration",
  ])("keeps %s closed", async (path) => {
    const response = await request(path, {
      method: "GET",
      headers: { cookie: ana.cookie },
    });

    expect(response.status).toBe(404);
  });
});

describe("authorization", () => {
  it("sends who is not signed in to the login page, with the request signed", async () => {
    const { response, location } = await authorize();

    expect(response.status).toBe(302);
    expect(location?.pathname).toBe("/login");
    expect(location?.searchParams.has("sig")).toBe(true);
  });

  it("asks who is signed in for consent", async () => {
    const { location } = await authorize({}, ana.cookie);

    expect(location?.pathname).toBe("/consent");
    expect(location?.searchParams.get("client_id")).toBe(claude.clientId);
  });

  it.each([
    "https://example.com/oauth/client-metadata",
    "https://claude.ai.example.com/oauth/client-metadata",
    "https://claude.ai/public/client-metadata",
  ])("refuses the client %s without fetching it", async (clientId) => {
    fetchDocument.mockClear();

    const { response } = await authorize({ client_id: clientId }, ana.cookie);

    expect(response.status).toBe(400);
    expect(fetchDocument).not.toHaveBeenCalled();
  });

  it("logs once that claude.ai did not answer", async () => {
    fetchDocument.mockRejectedValueOnce(new TypeError("network"));
    const spies = (["error", "warn"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );

    const { response } = await authorize(
      { client_id: "https://claude.ai/oauth/unreachable-client-metadata" },
      ana.cookie,
    );
    const lines = spies.flatMap((spy) => spy.mock.calls.map((args) => args.join(" ")));
    for (const spy of spies) {
      spy.mockRestore();
    }

    expect(response.status).toBe(400);
    expect(lines.filter((line) => line.includes('"failure"'))).toHaveLength(1);
  });

  it("refuses to redirect to another address", async () => {
    const { location } = await authorize(
      { redirect_uri: "https://example.com/callback" },
      ana.cookie,
    );

    expect(location?.host).not.toBe("example.com");
    expect(location?.pathname).not.toBe("/consent");
  });

  it("issues a token of the user, only for the MCP server and only to read", async () => {
    const tokens = await connectClaude(app, ana);

    expect(claimsOf(tokens.access_token)).toMatchObject({
      sub: ana.id,
      aud: "http://localhost/mcp",
      iss: "http://localhost/api/auth",
      scope: "expenses:read offline_access",
    });

    const refreshed = await requestToken(app, {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    });

    expect(refreshed.status).toBe(200);
  });

  it("answers a refresh token that it does not know with invalid_grant", async () => {
    const response = await requestToken(app, {
      grant_type: "refresh_token",
      refresh_token: "unknown",
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "invalid_grant" });
  });

  it("does not exchange a code without its verifier", async () => {
    const { location } = await authorize({}, ana.cookie);
    const code = location?.searchParams.get("code") ?? "";

    const response = await requestToken(app, {
      grant_type: "authorization_code",
      code,
      redirect_uri: claude.redirectUri,
      code_verifier: `${verifier}-of-someone-else`,
    });

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
  });

  it("keeps the connection after signing out of the app, until its tokens are deleted", async () => {
    const carla = await signIn("carla@example.com");
    const tokens = await connectClaude(app, carla);
    const refresh = (refreshToken: string) =>
      requestToken(app, { grant_type: "refresh_token", refresh_token: refreshToken });

    await request("/api/auth/sign-out", {
      method: "POST",
      headers: { cookie: carla.cookie, origin: "http://localhost" },
    });
    const refreshed = await refresh(tokens.refresh_token);
    const { refresh_token: next } = (await refreshed.json()) as Tokens;

    expect(refreshed.status).toBe(200);

    // As the README tells to cut every connection.
    await env.DB.exec("DELETE FROM oauth_refresh_token");
    await env.DB.exec("DELETE FROM oauth_consent");

    expect((await refresh(next)).status).toBe(400);
  });

  it("keeps sign-up disabled", async () => {
    const response = await request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({
        name: "Fictional",
        email: "new@example.com",
        password: "correct-horse-battery",
      }),
    });

    expect(response.status).toBeGreaterThanOrEqual(400);
  });
});
