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

export interface FakeTransaction {
  id: string;
  type?: string;
  description?: string;
  date?: string;
  amount?: number;
  amountInAccountCurrency?: number | null;
  operationType?: string | null;
  creditCardMetadata?: {
    installmentNumber?: number | null;
    totalInstallments?: number | null;
    purchaseDate?: string | null;
  } | null;
}

/**
 * A stand-in for the Pluggy API. Change `items`, `transactions`, which are by account, `pageSize` and the
 * errors between calls.
 */
export function fakePluggy(items: Record<string, FakeItem> = {}) {
  const pluggy = {
    items,
    transactions: {} as Record<string, FakeTransaction[]>,
    pageSize: 500,
    authError: undefined as number | undefined,
    transactionsError: undefined as number | undefined,
    /** Makes every page point at the one after the first, which then points at itself. */
    repeatsCursor: false,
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
      if (url.pathname === "/v2/transactions") {
        return pluggy.transactionsError
          ? failure(pluggy.transactionsError)
          : Response.json(transactionPage(pluggy, url.searchParams));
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

function transactionPage(
  {
    transactions,
    pageSize,
    repeatsCursor,
  }: { transactions: Record<string, FakeTransaction[]>; pageSize: number; repeatsCursor: boolean },
  query: URLSearchParams,
) {
  const accountId = query.get("accountId") ?? "";
  const dateFrom = query.get("dateFrom") ?? "";
  const start = Number(query.get("after")?.replace("start==", "") ?? 0);
  const found = (transactions[accountId] ?? [])
    .map((transaction) => ({
      type: "DEBIT",
      description: "Fictional Store",
      date: "2026-03-10T03:00:00.000Z",
      amount: -10,
      currencyCode: "BRL",
      status: "POSTED",
      balance: 1234.56,
      providerId: null,
      creditCardMetadata: null,
      ...transaction,
    }))
    .filter(({ date }) => date >= dateFrom);
  const end = repeatsCursor ? pageSize : start + pageSize;
  const next = new URLSearchParams({ accountId, after: `start==${end}` });

  return { results: found.slice(start, end), next: end < found.length ? `?${next}` : null };
}

function failure(status: number) {
  return Response.json({ message: "Fictional failure" }, { status });
}
