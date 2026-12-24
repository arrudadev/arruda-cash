import { vi } from "vitest";

export interface FakeAccount {
  id: string;
  type?: "BANK" | "CREDIT";
  subtype?: string;
  name: string;
  number?: string | null;
}

export interface FakeItem {
  status?: string;
  consentExpiresAt?: string | null;
  accounts?: FakeAccount[];
  /** Answers the item, or its accounts, with this HTTP status instead. */
  itemError?: number;
  accountsError?: number;
}

/** A stand-in for the Pluggy API. Change `items` and `authError` between calls. */
export function fakePluggy(items: Record<string, FakeItem> = {}) {
  const pluggy = {
    items,
    authError: undefined as number | undefined,
    fetch: vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.pathname === "/auth") {
        return pluggy.authError
          ? failure(pluggy.authError)
          : Response.json({ apiKey: "fake-api-key" });
      }
      if (url.pathname === "/accounts") {
        const item = pluggy.items[url.searchParams.get("itemId") ?? ""];
        if (item?.accountsError) {
          return failure(item.accountsError);
        }
        const results = (item?.accounts ?? []).map((account) => ({
          type: "BANK",
          subtype: "CHECKING_ACCOUNT",
          balance: 1234.56,
          owner: "Fictional Owner",
          taxNumber: "000.000.000-00",
          ...account,
        }));
        return Response.json({ page: 1, total: results.length, totalPages: 1, results });
      }

      const item = pluggy.items[url.pathname.replace("/items/", "")];
      if (!item || item.itemError) {
        return failure(item?.itemError ?? 404);
      }
      return Response.json({
        status: item.status ?? "UPDATED",
        executionStatus: "SUCCESS",
        consentExpiresAt: item.consentExpiresAt ?? null,
      });
    }),
  };
  return pluggy;
}

function failure(status: number) {
  return Response.json({ message: "Fictional failure" }, { status });
}
