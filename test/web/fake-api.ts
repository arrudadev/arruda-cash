import { type Mock, vi } from "vitest";
import type { AccountsOverview } from "@/features/accounts/lib/accounts";
import type { SyncStatus } from "@/features/sync/lib/sync";
import { overview } from "./accounts-fixtures";
import { syncStatus } from "./sync-fixtures";

type Respond = () => Response | Promise<Response>;

interface ApiRequest {
  method: string;
  path: string;
  body: unknown;
}

interface FakeApi {
  overview: AccountsOverview;
  sync: SyncStatus;
  requests: ApiRequest[];
  responses: Map<string, Respond>;
  respond(route: string, response: Respond): void;
  fail(route: string, status: number, code?: string): void;
  fetch: Mock<typeof fetch>;
}

/**
 * A stand-in for the API, with a signed-in user. It answers `/api/accounts` with `overview` and `/api/sync` with
 * `sync`, which starts to run on a `POST`. `respond` replaces the answer of one `"METHOD /path"`.
 */
export function fakeApi(initial: AccountsOverview = overview()) {
  const api: FakeApi = {
    overview: initial,
    sync: syncStatus(),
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
      if (path === "/api/sync") {
        if (method === "POST") {
          api.sync = { ...api.sync, state: "running" };
        }
        return Response.json(api.sync, { status: method === "POST" ? 202 : 200 });
      }
      return method === "PATCH" && !path.includes("/banks/")
        ? new Response(null, { status: 204 })
        : Response.json(api.overview, { status: path === "/api/accounts/banks" ? 201 : 200 });
    }),
  };
  return api;
}
