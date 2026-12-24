import { afterEach, describe, expect, it, vi } from "vitest";
import { type FakeItem, fakePluggy } from "../../../../test/worker/fake-pluggy";
import { PluggyClient, type PluggyError } from "./pluggy.client";

const credentials = { clientId: "fake-client-id", clientSecret: "fake-client-secret" };
const itemId = "11111111-1111-4111-8111-111111111111";

function clientWith(fetch: (input: string, init: RequestInit) => Promise<Response>) {
  return new PluggyClient({ ...credentials, fetch });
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
});
