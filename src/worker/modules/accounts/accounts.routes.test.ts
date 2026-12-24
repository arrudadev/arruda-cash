import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createAuth } from "@worker/modules/auth/auth";
import { UserProvisioningService } from "@worker/modules/auth/user-provisioning.service";
import { createPlatform } from "@worker/platform/platform";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakePluggy } from "../../../../test/worker/fake-pluggy";
import { AccountsRepository } from "./accounts.repository";
import type { AccountsOverview } from "./accounts.service";

const platform = createPlatform(env);
const repository = new AccountsRepository(platform.database);
const password = "correct-horse-battery";

interface Person {
  id: string;
  cookie: string;
}

let app: ReturnType<typeof createApp>;
let ana: Person;
let bia: Person;

async function signUp(email: string): Promise<Person> {
  const auth = createAuth({ ...platform, config: platform.config.auth });
  const { id } = await new UserProvisioningService(auth).createUser({
    name: "Fictional User",
    email,
    password,
  });
  const response = await createApp(platform).request("http://localhost/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify({ email, password }),
  });
  return { id, cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "" };
}

function call(person: Person, method: string, path: string, body?: unknown, target = app) {
  return target.request(`http://localhost/api/accounts${path}`, {
    method,
    headers: { cookie: person.cookie, "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

// Every answer carries the ID of its own request, so it is left out to compare two of them.
async function errorOf(response: Response) {
  const { error } = (await response.json()) as { error: { requestId?: string } };
  return { ...error, requestId: undefined };
}

async function overviewOf(person: Person) {
  const response = await call(person, "GET", "");
  return (await response.json()) as AccountsOverview;
}

async function addStoredBank(userId: string) {
  const id = crypto.randomUUID();
  await repository.createBank(
    userId,
    { id, name: "Banco Exemplo", pluggyItemId: crypto.randomUUID(), syncedAt: new Date() },
    {
      inserted: [
        {
          pluggyAccountId: crypto.randomUUID(),
          type: "checking",
          originalName: "Conta corrente",
          lastDigits: "0000",
        },
      ],
      found: [],
      missing: [],
    },
  );
  const account = (await repository.listAccounts(userId)).find(({ bankId }) => bankId === id);
  if (!account) {
    throw new Error("The account was not created");
  }
  return { bankId: id, accountId: account.id };
}

beforeAll(async () => {
  ana = await signUp("ana@example.com");
  bia = await signUp("bia@example.com");
  app = createApp({
    ...platform,
    config: {
      ...platform.config,
      pluggy: {
        clientId: "fake-client-id",
        clientSecret: "fake-client-secret",
        ownerUserId: ana.id,
      },
    },
  });
});

describe("GET /api/accounts", () => {
  it("needs a session", async () => {
    const response = await call({ id: "", cookie: "" }, "GET", "");

    expect(response.status).toBe(401);
  });

  it("returns only what belongs to who asks", async () => {
    const { bankId } = await addStoredBank(ana.id);

    await expect(overviewOf(ana)).resolves.toMatchObject({
      canSync: true,
      banks: [{ id: bankId }],
    });
    await expect(overviewOf(bia)).resolves.toEqual({
      canSync: false,
      firstChoice: false,
      lastSyncedAt: null,
      banks: [],
    });
  });
});

describe("PATCH /api/accounts/:id", () => {
  it("saves the name, trimmed, and whether it syncs", async () => {
    const { accountId } = await addStoredBank(bia.id);

    const response = await call(bia, "PATCH", `/${accountId}`, {
      displayName: "  Dia a dia  ",
      syncEnabled: true,
      userId: ana.id,
    });

    expect(response.status).toBe(204);
    const accounts = (await overviewOf(bia)).banks.flatMap((bank) => bank.accounts);
    expect(accounts).toContainEqual(
      expect.objectContaining({ id: accountId, displayName: "Dia a dia", syncEnabled: true }),
    );
  });

  it("answers for the account of another user as for one that does not exist", async () => {
    const { accountId } = await addStoredBank(ana.id);

    const others = await call(bia, "PATCH", `/${accountId}`, { syncEnabled: true });
    const missing = await call(bia, "PATCH", `/${crypto.randomUUID()}`, { syncEnabled: true });

    expect(others.status).toBe(404);
    await expect(errorOf(others)).resolves.toEqual(await errorOf(missing));
    await expect(repository.listAccounts(ana.id)).resolves.not.toContainEqual(
      expect.objectContaining({ syncEnabled: true }),
    );
  });

  it.each([
    ["nothing to change", {}],
    ["only unknown fields", { lastDigits: "1111" }],
    ["a name that is too long", { displayName: "a".repeat(61) }],
    ["a name that is not text", { displayName: null }],
  ])("refuses %s", async (_, body) => {
    const { accountId } = await addStoredBank(ana.id);

    const response = await call(ana, "PATCH", `/${accountId}`, body);

    expect(response.status).toBe(400);
  });
});

describe("bank routes", () => {
  const itemId = "11111111-1111-4111-8111-111111111111";
  const body = { name: "Banco Modelo", itemId: ` ${itemId.toUpperCase()} ` };
  let pluggy: ReturnType<typeof fakePluggy>;

  beforeEach(() => {
    pluggy = fakePluggy({ [itemId]: { accounts: [{ id: "a", name: "Conta digital" }] } });
    vi.spyOn(globalThis, "fetch").mockImplementation(pluggy.fetch);
  });

  it("adds a bank and then edits it, answering with the whole list", async () => {
    const added = await call(ana, "POST", "/banks", body);
    const overview = (await added.json()) as AccountsOverview;
    const bank = overview.banks.find((item) => item.itemId === itemId);

    expect(added.status).toBe(201);
    expect(bank).toMatchObject({
      name: "Banco Modelo",
      accounts: [{ originalName: "Conta digital" }],
    });

    const edited = await call(ana, "PATCH", `/banks/${bank?.id}`, { name: "Novo nome" });

    expect(edited.status).toBe(200);
    expect(((await edited.json()) as AccountsOverview).banks).toContainEqual(
      expect.objectContaining({ id: bank?.id, name: "Novo nome" }),
    );
  });

  it("answers for the bank of another user as for one that does not exist", async () => {
    const { bankId } = await addStoredBank(ana.id);

    const others = await call(bia, "PATCH", `/banks/${bankId}`, { name: "Invadido" });
    const missing = await call(bia, "PATCH", `/banks/${crypto.randomUUID()}`, { name: "Nada" });

    expect(others.status).toBe(404);
    await expect(errorOf(others)).resolves.toEqual(await errorOf(missing));
    await expect(repository.listBanks(ana.id)).resolves.not.toContainEqual(
      expect.objectContaining({ name: "Invadido" }),
    );
  });

  it("logs once that Pluggy failed, saying for whom", async () => {
    const unreadId = crypto.randomUUID();
    vi.spyOn(globalThis, "fetch").mockImplementation(
      fakePluggy({ [unreadId]: { itemError: 500 } }).fetch,
    );
    const warn = vi.spyOn(platform.logger, "warn").mockImplementation(() => {});

    const response = await call(ana, "POST", "/banks", { name: "Banco Modelo", itemId: unreadId });

    expect(response.status).toBe(502);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        userId: ana.id,
        code: "PLUGGY_UNAVAILABLE",
        source: "pluggy",
        kind: "unavailable",
        status: 500,
        operation: "GET /items",
      }),
      "failure",
    );
  });

  it("answers who is not the owner as an app without credentials, without calling Pluggy", async () => {
    const unconfigured = createApp(platform);

    const notOwner = await call(bia, "POST", "/banks", body);
    const noCredentials = await call(ana, "POST", "/banks", body, unconfigured);

    expect([notOwner.status, noCredentials.status]).toEqual([409, 409]);
    const answer = await errorOf(notOwner);
    expect(answer).toMatchObject({ code: "PLUGGY_NOT_CONFIGURED" });
    await expect(errorOf(noCredentials)).resolves.toEqual(answer);
    expect(pluggy.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["POST", "/banks", { name: "  ", itemId }],
    ["POST", "/banks", { name: "a".repeat(61), itemId }],
    ["POST", "/banks", { name: "Banco", itemId: "not-an-id" }],
    ["POST", "/banks", { name: "Banco" }],
    ["PATCH", `/banks/${itemId}`, {}],
    ["PATCH", "/banks/not-an-id", { name: "Banco" }],
  ])("refuses %s %s with %j", async (method, path, invalid) => {
    const response = await call(ana, method, path, invalid);

    expect(response.status).toBe(400);
  });
});

describe("POST /api/accounts/sync", () => {
  it("reads the banks of the owner and answers with the whole list", async () => {
    const { bankId } = await addStoredBank(ana.id);
    vi.spyOn(globalThis, "fetch").mockImplementation(fakePluggy().fetch);

    const response = await call(ana, "POST", "/sync");

    expect(response.status).toBe(200);
    expect(((await response.json()) as AccountsOverview).banks).toContainEqual(
      expect.objectContaining({ id: bankId, status: "not_found" }),
    );
  });

  it("answers who is not the owner as an app without credentials, without calling Pluggy", async () => {
    const pluggy = fakePluggy();
    vi.spyOn(globalThis, "fetch").mockImplementation(pluggy.fetch);
    const { bankId } = await addStoredBank(bia.id);
    const before = await repository.listBanks(ana.id);

    const notOwner = await call(bia, "POST", "/sync");
    const noCredentials = await call(ana, "POST", "/sync", undefined, createApp(platform));

    expect([notOwner.status, noCredentials.status]).toEqual([409, 409]);
    await expect(errorOf(notOwner)).resolves.toEqual(await errorOf(noCredentials));
    expect(pluggy.fetch).not.toHaveBeenCalled();
    await expect(repository.listBanks(ana.id)).resolves.toEqual(before);
    await expect(repository.listBanks(bia.id)).resolves.toContainEqual(
      expect.objectContaining({ id: bankId, status: "ok" }),
    );
  });
});
