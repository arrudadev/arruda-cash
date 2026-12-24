import { type Mock, vi } from "vitest";
import type { AccountsOverview } from "@/features/accounts/lib/accounts";
import { overview } from "./accounts-fixtures";

type Respond = () => Response | Promise<Response>;

interface ApiRequest {
  method: string;
  path: string;
  body: unknown;
}

interface AccountsApi {
  overview: AccountsOverview;
  requests: ApiRequest[];
  responses: Map<string, Respond>;
  respond(route: string, response: Respond): void;
  fail(route: string, status: number, code?: string): void;
  fetch: Mock<typeof fetch>;
}

/**
 * A stand-in for the API, with a signed-in user. It answers `/api/accounts` with `overview`, and `respond`
 * replaces the answer of one `"METHOD /path"`.
 */
export function accountsApi(initial: AccountsOverview = overview()) {
  const api: AccountsApi = {
    overview: initial,
    requests: [],
    responses: new Map<string, Respond>(),
    respond(route, response) {
      api.responses.set(route, response);
    },
    fail(route, status, code = "UNKNOWN") {
      api.respond(route, () => Response.json({ error: { code } }, { status }));
    },
    fetch: vi.fn<typeof fetch>(async (input, init) => {
      const path = new URL(input instanceof Request ? input.url : input, location.origin).pathname;
      const method = init?.method ?? "GET";
      if (path === "/api/auth/get-session") {
        return Response.json({ user: { id: "1", email: "ana@example.com" }, session: { id: "1" } });
      }
      api.requests.push({ method, path, body: init?.body && JSON.parse(String(init.body)) });
      const custom = api.responses.get(`${method} ${path}`);
      if (custom) {
        return custom();
      }
      return method === "PATCH" && !path.includes("/banks/")
        ? new Response(null, { status: 204 })
        : Response.json(api.overview, { status: path === "/api/accounts/banks" ? 201 : 200 });
    }),
  };
  return api;
}
