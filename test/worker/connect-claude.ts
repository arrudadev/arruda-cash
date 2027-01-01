import type { createApp } from "@worker/app";
import { vi } from "vitest";
import type { Person } from "./sign-in";

export const claude = {
  clientId: "https://claude.ai/oauth/mcp-oauth-client-metadata",
  redirectUri: "https://claude.ai/api/mcp/auth_callback",
};

// As Claude publishes it, with a grant that this server does not issue.
const document = {
  client_id: claude.clientId,
  client_name: "Claude",
  client_uri: "https://claude.ai",
  redirect_uris: [claude.redirectUri],
  grant_types: [
    "authorization_code",
    "refresh_token",
    "urn:ietf:params:oauth:grant-type:jwt-bearer",
  ],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
};

/** The one request that the server makes while someone connects: for the document of Claude. */
export function stubClaudeDocument() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json(document));
}

export const verifier = "fictional-code-verifier-with-at-least-43-characters";

export async function authorizationQuery(overrides: Record<string, string> = {}) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  return new URLSearchParams({
    response_type: "code",
    client_id: claude.clientId,
    redirect_uri: claude.redirectUri,
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: "expenses:read offline_access",
    state: "fictional-state",
    resource: "http://localhost/mcp",
    ...overrides,
  });
}

export function requestToken(app: App, body: Record<string, string>) {
  return app.request("http://localhost/api/auth/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: claude.clientId, ...body }).toString(),
  });
}

export interface Tokens {
  access_token: string;
  refresh_token: string;
  scope: string;
}

/** Goes through the consent as `person`, and exchanges the code for tokens, as Claude does. */
export async function connectClaude(app: App, person: Person) {
  const authorize = await app.request(
    `http://localhost/api/auth/oauth2/authorize?${await authorizationQuery()}`,
    { headers: { cookie: person.cookie, accept: "text/html" } },
  );
  let next = new URL(authorize.headers.get("location") ?? "", "http://localhost");

  if (next.pathname === "/consent") {
    const consent = await app.request("http://localhost/api/auth/oauth2/consent", {
      method: "POST",
      headers: {
        cookie: person.cookie,
        origin: "http://localhost",
        "content-type": "application/json",
      },
      body: JSON.stringify({ accept: true, oauth_query: next.search.slice(1) }),
    });
    next = new URL(((await consent.json()) as { url: string }).url);
  }

  const response = await requestToken(app, {
    grant_type: "authorization_code",
    code: next.searchParams.get("code") ?? "",
    redirect_uri: claude.redirectUri,
    code_verifier: verifier,
    resource: "http://localhost/mcp",
  });
  return (await response.json()) as Tokens;
}

type App = ReturnType<typeof createApp>;
