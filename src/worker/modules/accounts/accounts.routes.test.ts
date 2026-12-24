import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createAuth } from "@worker/modules/auth/auth";
import { UserProvisioningService } from "@worker/modules/auth/user-provisioning.service";
import { createPlatform } from "@worker/platform/platform";
import { beforeAll, describe, expect, it } from "vitest";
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
    expect(await others.json()).toEqual(await missing.json());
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
