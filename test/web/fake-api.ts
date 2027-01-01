import { type Mock, vi } from "vitest";
import type { AccountsOverview } from "@/features/accounts/lib/accounts";
import type { Category } from "@/features/categories/lib/categories";
import type {
  Commitment,
  CommitmentData,
  Installment,
} from "@/features/commitments/lib/commitments";
import { isOverviewType } from "@/features/overview/lib/overview";
import type { Rule, RulePreview, RuleResult } from "@/features/rules/lib/rules";
import type { SyncStatus } from "@/features/sync/lib/sync";
import type { Correction, Transaction } from "@/features/transactions/lib/transactions";
import { addMonths } from "@/global/lib/dates";
import { overview } from "./accounts-fixtures";
import { monthOverview } from "./overview-fixtures";
import { preview } from "./rules-fixtures";
import { syncStatus } from "./sync-fixtures";
import { search } from "./transactions-fixtures";

type Respond = () => Response | Promise<Response>;

interface ApiRequest {
  method: string;
  path: string;
  body: unknown;
}

interface FakeApi {
  overview: AccountsOverview;
  sync: SyncStatus;
  transactions: Transaction[];
  categories: Category[];
  commitments: Commitment[];
  installments: Installment[];
  rules: Rule[];
  /** The IDs of the rules that any transaction has the words of, the one that wins first. */
  matchingIds: string[];
  preview: RulePreview;
  /** The month from which to import. Choosing one deletes the `transactions` before it. */
  importStart: string | null;
  requests: ApiRequest[];
  responses: Map<string, Respond>;
  respond(route: string, response: Respond): void;
  fail(route: string, status: number, code?: string): void;
  fetch: Mock<typeof fetch>;
}

/**
 * A stand-in for the API, with a signed-in user. It answers `/api/accounts` with `overview`, `/api/sync` with
 * `sync`, which starts to run on a `POST`, searches in and totals `transactions` and keeps `categories`, `commitments` and
 * `rules`, in the order they were added. The `installments` of a month come with its commitments, and change as the
 * transactions do. A rule finds `preview`, whatever its text, and gives its result to the transaction it is
 * made from. `respond` replaces the answer of one
 * `"METHOD /path"`.
 */
export function fakeApi(initial: AccountsOverview = overview()) {
  const api: FakeApi = {
    overview: initial,
    sync: syncStatus(),
    transactions: [],
    categories: [],
    commitments: [],
    installments: [],
    rules: [],
    matchingIds: [],
    preview: preview(),
    importStart: null,
    requests: [],
    responses: new Map<string, Respond>(),
    respond(route, response) {
      api.responses.set(route, response);
    },
    fail(route, status, code = "UNKNOWN") {
      api.respond(route, () => Response.json({ error: { code } }, { status }));
    },
    fetch: vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input, location.origin);
      const path = url.pathname;
      const method = init?.method ?? "GET";
      if (path === "/api/auth/get-session") {
        return Response.json({ user: { id: "1", email: "ana@example.com" }, session: { id: "1" } });
      }
      api.requests.push({
        method,
        path: path + url.search,
        body: init?.body && JSON.parse(String(init.body)),
      });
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
      if (path.startsWith("/api/import-start")) {
        return importStart(api, method, url.searchParams.get("month"), init?.body);
      }
      if (path === "/api/overview") {
        const month = url.searchParams.get("month") ?? "";
        const until = url.searchParams.get("until") ?? month;
        const asked = url.searchParams.get("type");
        const type = isOverviewType(asked) ? asked : undefined;
        return Response.json(
          monthOverview(api.transactions, {
            month,
            until,
            type,
            categories: api.categories,
            importStart: api.importStart,
          }),
        );
      }
      if (path === "/api/transactions/search") {
        return Response.json(
          search(api.transactions, JSON.parse(String(init?.body)), api.categories),
        );
      }
      const [, categoryPath, categoryId] = path.match(/^\/api\/categories(\/([^/]+))?$/) ?? [];
      if (categoryPath !== undefined || path === "/api/categories") {
        const moveTo = url.searchParams.get("moveTo");
        return categories(api, method, categoryId, init?.body, moveTo);
      }
      if (path === "/api/commitments/months") {
        return committedMonths(api, url.searchParams);
      }
      if (path.startsWith("/api/commitments")) {
        const id = path.slice("/api/commitments/".length);
        return commitments(api, method, id, url.searchParams.get("month") ?? "", init?.body);
      }
      if (path.startsWith("/api/rules")) {
        return rules(api, method, path.slice("/api/rules".length), init?.body);
      }
      const [, id, action] =
        path.match(
          /^\/api\/transactions\/([^/]+)(?:\/(keep|correction|description|month|purchase))?$/,
        ) ?? [];
      if (action === "purchase") {
        return Response.json({ namesAll: true });
      }
      if (id) {
        transaction(api, id, action, init?.body);
        return new Response(null, { status: 204 });
      }
      return method === "PATCH" && !path.includes("/banks/")
        ? new Response(null, { status: 204 })
        : Response.json(api.overview, { status: path === "/api/accounts/banks" ? 201 : 200 });
    }),
  };
  return api;
}

function importStart(api: FakeApi, method: string, asked: string | null, body: unknown) {
  if (method === "GET" && !asked) {
    return Response.json({ month: api.importStart });
  }
  const month = asked ?? (JSON.parse(String(body)) as { month: string }).month;
  const kept = api.transactions.filter(({ date }) => date.slice(0, 7) >= month);
  const removed = api.transactions.length - kept.length;
  if (method === "PUT") {
    api.importStart = month;
    api.transactions = kept;
  }
  return Response.json({ removed });
}

function transaction(api: FakeApi, id: string, action: string | undefined, body: unknown) {
  if (!action) {
    api.transactions = api.transactions.filter((item) => item.id !== id);
    return;
  }
  const changes = changesOf(action, body);
  const changed = <Item extends Transaction>(item: Item) =>
    item.id === id ? { ...item, ...changes } : item;
  api.transactions = api.transactions.map(changed);
  api.installments = api.installments.map(changed);
}

function changesOf(action: string, body: unknown): Partial<Transaction> {
  if (action === "keep") {
    return { needsReview: false };
  }
  if (action === "description") {
    const { description } = JSON.parse(String(body)) as { description: string | null };
    return { ownDescription: description };
  }
  if (action === "month") {
    const { month } = JSON.parse(String(body)) as { month: string | null };
    return { ownMonth: month };
  }
  return { categoryId: null, ignoredReason: null, ...(JSON.parse(String(body)) as Correction) };
}

function categories(
  api: FakeApi,
  method: string,
  id: string | undefined,
  body: unknown,
  moveTo: string | null,
) {
  if (method === "GET") {
    return Response.json(api.categories);
  }
  if (method === "DELETE") {
    api.categories = api.categories.filter((item) => item.id !== id);
    api.transactions = api.transactions.map((item) =>
      item.categoryId === id ? { ...item, categoryId: moveTo === "none" ? null : moveTo } : item,
    );
    return new Response(null, { status: 204 });
  }
  const data = JSON.parse(String(body)) as Pick<Category, "name" | "color" | "commitment">;
  if (method === "POST") {
    const created = { id: crypto.randomUUID(), transactionCount: 0, ruleCount: 0, ...data };
    api.categories = [...api.categories, created];
    return Response.json(created, { status: 201 });
  }
  api.categories = api.categories.map((item) => (item.id === id ? { ...item, ...data } : item));
  return new Response(null, { status: 204 });
}

function committedMonths(api: FakeApi, params: URLSearchParams) {
  const from = params.get("from") ?? "";
  const until = params.get("until") ?? "";
  const months = [];
  for (let month = from; month <= until; month = addMonths(month, 1)) {
    months.push({
      month,
      billsCents: commitmentsIn(api, month).reduce((sum, item) => sum + item.amountCents, 0),
      installmentsCents: installmentsIn(api, month).reduce(
        (sum, item) => sum - item.amountCents,
        0,
      ),
    });
  }
  return Response.json({ months });
}

function commitmentsIn(api: FakeApi, month: string) {
  return api.commitments.filter(
    ({ startMonth, endMonth }) => startMonth <= month && (!endMonth || endMonth >= month),
  );
}

function installmentsIn(api: FakeApi, month: string) {
  return api.installments.filter(
    ({ date, ownMonth, ignoredReason }) =>
      (ownMonth ?? date.slice(0, 7)) === month && !ignoredReason,
  );
}

// The order is the one in which they were added, as the API's own is tested in the worker.
function commitments(api: FakeApi, method: string, id: string, month: string, body: unknown) {
  if (method === "GET") {
    return Response.json({
      hasAny: api.commitments.length > 0,
      items: commitmentsIn(api, month),
      installments: installmentsIn(api, month),
    });
  }
  if (method === "DELETE") {
    api.commitments = api.commitments.filter((item) => item.id !== id);
    return new Response(null, { status: 204 });
  }
  const data = JSON.parse(String(body)) as CommitmentData;
  if (method === "POST") {
    const created = { ...data, id: crypto.randomUUID() };
    api.commitments = [...api.commitments, created];
    return Response.json({ id: created.id }, { status: 201 });
  }
  api.commitments = api.commitments.map((item) => (item.id === id ? { ...data, id } : item));
  return new Response(null, { status: 204 });
}

function rules(api: FakeApi, method: string, path: string, body: unknown) {
  if (path.startsWith("/matching/")) {
    return matching(api, path.slice("/matching/".length));
  }
  if (method === "GET") {
    return Response.json(api.rules);
  }
  if (path === "/preview") {
    return Response.json(api.preview);
  }
  const id = path.slice(1);
  if (method === "DELETE") {
    api.rules = api.rules.filter((item) => item.id !== id);
    return new Response(null, { status: 204 });
  }
  const { text, apply, transactionId, ...result } = JSON.parse(String(body)) as {
    text: string;
    apply: boolean;
    transactionId?: string;
  } & RuleResult;
  const data = { text, categoryId: null, ignoredReason: null, ...result };
  if (method === "POST") {
    const created = {
      ...data,
      id: crypto.randomUUID(),
      transactionCount: apply ? api.preview.changes : 0,
    };
    api.rules = [...api.rules, created];
    if (transactionId) {
      transaction(api, transactionId, "correction", JSON.stringify(result));
    }
    return Response.json({ id: created.id }, { status: 201 });
  }
  api.rules = api.rules.map((item) => (item.id === id ? { ...item, ...data } : item));
  return new Response(null, { status: 204 });
}

// Which words a transaction has is tested in the worker, so the test says which rules match.
function matching(api: FakeApi, transactionId: string) {
  const found = api.transactions.find(({ id }) => id === transactionId);
  if (!found) {
    return Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
  }
  const { categoryId, ignoredReason } = found;
  return Response.json({ ruleIds: api.matchingIds, categoryId, ignoredReason });
}
