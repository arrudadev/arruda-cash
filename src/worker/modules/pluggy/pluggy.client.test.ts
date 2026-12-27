import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type FakeItem,
  type FakeTransaction,
  fakePluggy,
} from "../../../../test/worker/fake-pluggy";
import { PluggyClient, type PluggyError } from "./pluggy.client";

const credentials = { clientId: "fake-client-id", clientSecret: "fake-client-secret" };
const itemId = "11111111-1111-4111-8111-111111111111";

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

function clientWith(fetch: Fetch) {
  return new PluggyClient({ ...credentials, fetch, retryPauseMs: 0 });
}

const authenticated = () => Response.json({ apiKey: "key" });
const itemRead = () => Response.json({ status: "UPDATED" });
const failed = (status: number) => new Response("{}", { status });

/** `null` in `answers` is a network failure. */
function fetchAnswering(...answers: (Response | null)[]) {
  const fetch = vi.fn<Fetch>().mockResolvedValueOnce(authenticated());
  for (const answer of answers) {
    if (answer) {
      fetch.mockResolvedValueOnce(answer);
    } else {
      fetch.mockRejectedValueOnce(new TypeError("Network connection lost"));
    }
  }
  return fetch;
}

async function sessionFor(item: FakeItem) {
  return clientWith(fakePluggy({ [itemId]: item }).fetch).connect();
}

async function failureOf(promise: Promise<unknown>) {
  return promise.then(
    () => {
      throw new Error("Expected the call to fail");
    },
    (error: PluggyError) => error,
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("PluggyClient", () => {
  it("authenticates with the keys and sends the API key in the following calls", async () => {
    const pluggy = fakePluggy({ [itemId]: {} });

    const session = await clientWith(pluggy.fetch).connect();
    await session.getItem(itemId);
    await session.listAccounts(itemId);

    const calls = pluggy.fetch.mock.calls.map(([url, init]) => ({
      url,
      method: init?.method ?? "GET",
      body: init?.body,
      headers: init?.headers,
    }));
    expect(calls).toEqual([
      {
        url: "https://api.pluggy.ai/auth",
        method: "POST",
        body: JSON.stringify(credentials),
        headers: { "content-type": "application/json" },
      },
      {
        url: `https://api.pluggy.ai/items/${itemId}`,
        method: "GET",
        body: undefined,
        headers: { "X-API-KEY": "fake-api-key" },
      },
      {
        url: `https://api.pluggy.ai/accounts?itemId=${itemId}`,
        method: "GET",
        body: undefined,
        headers: { "X-API-KEY": "fake-api-key" },
      },
    ]);
  });

  it("encodes the item ID in the address", async () => {
    const pluggy = fakePluggy();
    const session = await clientWith(pluggy.fetch).connect();

    await session.listAccounts("a&b/c");

    expect(pluggy.fetch).toHaveBeenLastCalledWith(
      "https://api.pluggy.ai/accounts?itemId=a%26b%2Fc",
      expect.anything(),
    );
  });

  it.each([
    ["an updated item", { status: "UPDATED" }, "ok"],
    ["an outdated item", { status: "OUTDATED" }, "ok"],
    ["an item being updated", { status: "UPDATING" }, "ok"],
    ["a consent that is still valid", { consentExpiresAt: "2999-01-01T00:00:00.000Z" }, "ok"],
    ["a login error", { status: "LOGIN_ERROR" }, "expired"],
    ["a consent in the past", { consentExpiresAt: "2000-01-01T00:00:00.000Z" }, "expired"],
  ])("reads %s", async (_, item, state) => {
    const session = await sessionFor(item);

    await expect(session.getItem(itemId)).resolves.toEqual({ state });
  });

  it("keeps only what the app uses of each account", async () => {
    const session = await sessionFor({
      accounts: [
        { id: "a", name: "Conta", number: "12345-6" },
        { id: "b", name: "Reserva", subtype: "SAVINGS_ACCOUNT", number: "12345-6/500" },
        { id: "c", name: "Cartão", type: "CREDIT", subtype: "CREDIT_CARD", number: "xxxx9876" },
      ],
    });

    await expect(session.listAccounts(itemId)).resolves.toEqual([
      { id: "a", type: "checking", name: "Conta", lastDigits: "3456" },
      { id: "b", type: "savings", name: "Reserva", lastDigits: "3456" },
      { id: "c", type: "credit_card", name: "Cartão", lastDigits: "9876" },
    ]);
  });

  it.each([
    ["0001/12345-6", "3456"],
    ["000/0001/12345-6", "3456"],
    ["0001/123456", "3456"],
    ["123456/500", "3456"],
    ["12", "12"],
    ["", null],
    ["--", null],
    [null, null],
  ])("takes the last digits of the number %j", async (number, lastDigits) => {
    const session = await sessionFor({ accounts: [{ id: "a", name: "Conta", number }] });

    await expect(session.listAccounts(itemId)).resolves.toMatchObject([{ lastDigits }]);
  });

  it.each([
    [404, "not_found"],
    [401, "unauthorized"],
    [403, "unauthorized"],
    [400, "rejected"],
    [422, "rejected"],
    [408, "unavailable"],
    [429, "unavailable"],
    [500, "unavailable"],
  ])("reports the status %i as %s", async (status, kind) => {
    const session = await sessionFor({ itemError: status });

    await expect(session.getItem(itemId)).rejects.toMatchObject({
      name: "PluggyError",
      kind,
      status,
    });
  });

  it("reports rejected keys", async () => {
    const pluggy = fakePluggy();
    pluggy.authError = 401;

    await expect(clientWith(pluggy.fetch).connect()).rejects.toMatchObject({
      kind: "unauthorized",
    });
  });

  it("gives up after ten seconds", async () => {
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(AbortSignal.abort(new DOMException("Timed out", "TimeoutError")));
    const fetch = vi.fn(async (_: string, init: RequestInit) => {
      init.signal?.throwIfAborted();
      return Response.json({ apiKey: "key" });
    });

    await expect(clientWith(fetch).connect()).rejects.toMatchObject({
      kind: "unavailable",
      status: undefined,
    });
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each([
    ["the network fails", null],
    ["it answers 500", failed(500)],
    ["it answers 502", failed(502)],
    ["it answers 503", failed(503)],
    ["it answers 504", failed(504)],
  ])("calls again when %s", async (_, failure) => {
    const fetch = fetchAnswering(failure, itemRead());
    const session = await clientWith(fetch).connect();

    await expect(session.getItem(itemId)).resolves.toEqual({ state: "ok" });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("keeps why a call did not get through", async () => {
    const fetch = fetchAnswering(null, null);
    const session = await clientWith(fetch).connect();

    const error = await failureOf(session.getItem(itemId));

    expect(error.cause).toEqual(new TypeError("Network connection lost"));
  });

  it("does not accept a key that could not be sent in a header", async () => {
    const fetch = vi.fn<Fetch>(async () => Response.json({ apiKey: "secret\nkey" }));

    const error = await failureOf(clientWith(fetch).connect());

    expect(error).toMatchObject({ kind: "invalid_response", issues: ["apiKey: invalid_format"] });
    expect(JSON.stringify([error.message, error.issues])).not.toContain("secret");
  });

  it.each([400, 401, 404, 429, 501])("does not call again after a %i", async (status) => {
    const fetch = fetchAnswering(failed(status));
    const session = await clientWith(fetch).connect();

    await expect(session.getItem(itemId)).rejects.toMatchObject({ status });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("calls again only once", async () => {
    const fetch = fetchAnswering(failed(500), failed(503));
    const session = await clientWith(fetch).connect();

    await expect(session.getItem(itemId)).rejects.toMatchObject({
      kind: "unavailable",
      status: 503,
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("stops calling again after three times in a session", async () => {
    const fetch = vi.fn<Fetch>(async () => failed(503)).mockResolvedValueOnce(authenticated());
    const session = await clientWith(fetch).connect();

    for (let call = 0; call < 7; call++) {
      await failureOf(session.getItem(itemId));
    }

    // The authentication, seven calls and three repetitions.
    expect(fetch).toHaveBeenCalledTimes(11);
  });

  it("waits half a second before calling again", async () => {
    vi.useFakeTimers();
    const fetch = vi
      .fn<Fetch>()
      .mockResolvedValueOnce(failed(503))
      .mockResolvedValueOnce(authenticated());
    const connecting = new PluggyClient({ ...credentials, fetch }).connect();

    await vi.advanceTimersByTimeAsync(499);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    await expect(connecting).resolves.toBeDefined();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("says which fields of a response did not match", async () => {
    const fetch = vi
      .fn<(input: string, init: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(Response.json({ apiKey: "secret-api-key" }))
      .mockResolvedValueOnce(Response.json({ results: [{ id: 1, type: "BANK" }] }));
    const session = await clientWith(fetch).connect();

    const error = await failureOf(session.listAccounts(itemId));

    expect(error.issues).toEqual(["results.0.id: invalid_type", "results.0.name: invalid_type"]);
  });

  it("is unavailable when the time runs out while the answer is read", async () => {
    const controller = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    const fetch = vi.fn(async () => {
      controller.abort();
      return new Response("cut off");
    });

    await expect(clientWith(fetch).connect()).rejects.toMatchObject({
      kind: "unavailable",
      status: 200,
    });
  });

  it.each([
    ["is not JSON", new Response("<html>Fictional Owner</html>")],
    ["has another shape", Response.json({ results: [{ id: 1, owner: "Fictional Owner" }] })],
  ])("reports a response that %s, without quoting it", async (_, response) => {
    const fetch = vi
      .fn<(input: string, init: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(Response.json({ apiKey: "secret-api-key" }))
      .mockResolvedValueOnce(response);
    const session = await clientWith(fetch).connect();

    const error = await failureOf(session.listAccounts(itemId));

    expect(error).toMatchObject({ kind: "invalid_response", status: 200 });
    expect(JSON.stringify([error.message, error.issues])).not.toContain("Fictional");
    expect(error.cause).toBeUndefined();
    const text = `${error.message} ${error.stack} ${JSON.stringify(error)}`;
    for (const secret of ["Fictional Owner", "secret-api-key", "fake-client", itemId]) {
      expect(text).not.toContain(secret);
    }
  });

  describe("listTransactions", () => {
    const accountId = "33333333-3333-4333-8333-333333333333";
    const firstPage = { dateFrom: "2026-01-01", after: null };

    async function sessionWith(...transactions: FakeTransaction[]) {
      const pluggy = fakePluggy();
      pluggy.transactions[accountId] = transactions;
      return { pluggy, session: await clientWith(pluggy.fetch).connect() };
    }

    const answering = async (body: unknown) =>
      clientWith(fetchAnswering(Response.json(body))).connect();

    it("asks for the account from a day on", async () => {
      const { pluggy, session } = await sessionWith();

      await expect(session.listTransactions(accountId, firstPage)).resolves.toEqual({
        transactions: [],
        next: null,
      });
      expect(pluggy.fetch).toHaveBeenLastCalledWith(
        `https://api.pluggy.ai/v2/transactions?accountId=${accountId}&dateFrom=2026-01-01`,
        expect.objectContaining({ headers: { "X-API-KEY": "fake-api-key" } }),
      );
    });

    it("keeps only what the app uses of each transaction", async () => {
      const { session } = await sessionWith(
        {
          id: "a",
          type: "CREDIT",
          description: "Fictional Employer",
          date: "2026-03-10T03:00:00.000Z",
          amount: 50.25,
          operationType: "PIX",
        },
        {
          id: "b",
          amount: 12.5,
          creditCardMetadata: {
            installmentNumber: 2,
            totalInstallments: 10,
            purchaseDate: "2026-02-10T03:00:00.000Z",
          },
        },
      );

      const { transactions } = await session.listTransactions(accountId, firstPage);

      expect(transactions).toEqual([
        {
          id: "a",
          type: "CREDIT",
          description: "Fictional Employer",
          date: new Date("2026-03-10T03:00:00.000Z"),
          amount: 50.25,
          operationType: "PIX",
          installment: null,
        },
        {
          id: "b",
          type: "DEBIT",
          description: "Fictional Store",
          date: new Date("2026-03-10T03:00:00.000Z"),
          amount: 12.5,
          operationType: null,
          installment: {
            number: 2,
            total: 10,
            purchaseDate: new Date("2026-02-10T03:00:00.000Z"),
          },
        },
      ]);
    });

    it.each([
      ["the converted amount of a purchase abroad", 55.1, 55.1],
      ["zero when that is the converted amount", 0, 0],
      ["the amount when there is no converted one", null, 10],
    ])("uses %s", async (_, amountInAccountCurrency, amount) => {
      const { session } = await sessionWith({ id: "a", amount: 10, amountInAccountCurrency });

      const page = await session.listTransactions(accountId, firstPage);

      expect(page.transactions).toMatchObject([{ amount }]);
    });

    it.each([
      ["no number", { totalInstallments: 3 }, null],
      ["no total", { installmentNumber: 1 }, null],
      [
        "no purchase date",
        { installmentNumber: 1, totalInstallments: 3 },
        { number: 1, total: 3, purchaseDate: null },
      ],
    ])("reads an installment with %s", async (_, creditCardMetadata, installment) => {
      const { session } = await sessionWith({ id: "a", creditCardMetadata });

      const page = await session.listTransactions(accountId, firstPage);

      expect(page.transactions).toMatchObject([{ installment }]);
    });

    it("reads page after page until the last one", async () => {
      const { pluggy, session } = await sessionWith({ id: "a" }, { id: "b" }, { id: "c" });
      pluggy.pageSize = 2;

      const first = await session.listTransactions(accountId, firstPage);
      const second = await session.listTransactions(accountId, { ...firstPage, after: first.next });

      expect(first.next).toBe("start==2");
      expect(first.transactions.map(({ id }) => id)).toEqual(["a", "b"]);
      expect(second).toMatchObject({ transactions: [{ id: "c" }], next: null });
    });

    it.each([
      ["encoded", "?accountId=a&after=MjAy%2BMC0%3D"],
      ["not encoded", "?accountId=a&after=MjAy+MC0="],
    ])("takes the cursor of the next page when it comes %s", async (_, next) => {
      const session = await answering({ results: [], next });

      await expect(session.listTransactions(accountId, firstPage)).resolves.toMatchObject({
        next: "MjAy+MC0=",
      });
    });

    it.each([
      ["does not say whether there is another page", { results: [] }, "next: invalid_type"],
      ["has no cursor", { results: [], next: "?accountId=a" }, "next: custom"],
      [
        "has an unknown type and an invalid date",
        {
          results: [{ id: "a", type: "OTHER", description: "x", date: "soon", amount: 1 }],
          next: null,
        },
        "results.0.type: invalid_value",
        "results.0.date: invalid_type",
      ],
    ])("refuses a page that %s", async (_, body, ...issues) => {
      const session = await answering(body);

      await expect(session.listTransactions(accountId, firstPage)).rejects.toMatchObject({
        kind: "invalid_response",
        operation: "GET /v2/transactions",
        issues,
      });
    });

    it("refuses a page that points at itself", async () => {
      const session = await answering({ results: [], next: "?accountId=a&after=MjAy+MC0=" });

      await expect(
        session.listTransactions(accountId, { ...firstPage, after: "MjAy+MC0=" }),
      ).rejects.toMatchObject({
        kind: "invalid_response",
        status: 200,
        operation: "GET /v2/transactions",
        issues: ["next: custom"],
      });
    });

    it("reports a failure", async () => {
      const { pluggy, session } = await sessionWith();
      pluggy.transactionsError = 429;

      await expect(session.listTransactions(accountId, firstPage)).rejects.toMatchObject({
        kind: "unavailable",
        status: 429,
      });
    });
  });
});
