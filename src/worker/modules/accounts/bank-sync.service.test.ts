import { env } from "cloudflare:workers";
import { PluggyClient } from "@worker/modules/pluggy/pluggy.client";
import { PluggyService } from "@worker/modules/pluggy/pluggy.service";
import { createDatabase } from "@worker/platform/database/database";
import { createLogger } from "@worker/platform/logger/logger";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUser } from "../../../../test/worker/create-user";
import { type FakeAccount, type FakeItem, fakePluggy } from "../../../../test/worker/fake-pluggy";
import { AccountsRepository } from "./accounts.repository";
import { activeBankLimit, BankSyncService } from "./bank-sync.service";

const repository = new AccountsRepository(createDatabase(env.DB));
const logger = createLogger();

const itemId = "11111111-1111-4111-8111-111111111111";
const newItemId = "22222222-2222-4222-8222-222222222222";

const checking: FakeAccount = { id: "checking", name: "Conta corrente", number: "0001/12345-0" };
const card: FakeAccount = {
  id: "card",
  name: "Cartão",
  type: "CREDIT",
  subtype: "CREDIT_CARD",
  number: "9999",
};

let owner: string;
let pluggy: ReturnType<typeof fakePluggy>;

function serviceFor(
  ownerUserId: string | undefined = owner,
  fetch: (input: string, init: RequestInit) => Promise<Response> = pluggy.fetch,
) {
  const client = new PluggyClient({
    clientId: "fake-client-id",
    clientSecret: "fake-client-secret",
    fetch,
  });
  const credentials = ownerUserId ? { userId: ownerUserId, client } : undefined;
  return new BankSyncService(repository, new PluggyService(credentials), logger);
}

const addBank = (id = itemId, userId = owner) =>
  serviceFor().addBank(userId, { name: "Banco Exemplo", itemId: id });

async function onlyBank() {
  const [bank, ...others] = await repository.listBanks(owner);
  if (!bank || others.length) {
    throw new Error("Expected one bank");
  }
  return bank;
}

async function storedAccount(pluggyAccountId: string) {
  const accounts = await repository.listAccounts(owner);
  const account = accounts.find((item) => item.pluggyAccountId === pluggyAccountId);
  if (!account) {
    throw new Error(`No account ${pluggyAccountId}`);
  }
  return account;
}

async function addStoredBank(userId: string, active = true) {
  const id = crypto.randomUUID();
  await repository.createBank(
    userId,
    { id, name: "Banco Modelo", pluggyItemId: crypto.randomUUID(), syncedAt: null },
    { inserted: [], found: [], missing: [] },
  );
  await repository.saveBank(userId, id, { active });
  return id;
}

beforeEach(async () => {
  vi.spyOn(logger, "warn").mockImplementation(() => {});
  owner = await createUser();
  pluggy = fakePluggy({ [itemId]: { accounts: [checking, card] } });
});

describe("addBank", () => {
  it("saves the bank with its accounts turned off and not reviewed", async () => {
    await addBank();

    const bank = await onlyBank();
    expect(bank).toMatchObject({ pluggyItemId: itemId, status: "ok", syncedAt: expect.any(Date) });
    await expect(storedAccount("card")).resolves.toMatchObject({
      bankId: bank.id,
      type: "credit_card",
      lastDigits: "9999",
      syncEnabled: false,
      reviewedAt: null,
    });
    await expect(storedAccount("checking")).resolves.toMatchObject({ lastDigits: "3450" });
  });

  it("refuses a connection that was already added, even to an inactive bank", async () => {
    await addBank();
    await repository.saveBank(owner, (await onlyBank()).id, { active: false });
    pluggy.fetch.mockClear();

    await expect(addBank()).rejects.toMatchObject({ code: "BANK_ALREADY_ADDED" });
    expect(pluggy.fetch).not.toHaveBeenCalled();
  });

  it("limits the active banks", async () => {
    for (let count = 0; count < activeBankLimit; count++) {
      await addStoredBank(owner);
    }

    await expect(addBank()).rejects.toMatchObject({ code: "BANK_LIMIT_REACHED" });
    expect(pluggy.fetch).not.toHaveBeenCalled();
  });

  it("does not count the inactive banks against the limit", async () => {
    for (let count = 0; count < activeBankLimit; count++) {
      await addStoredBank(owner, count > 0);
    }

    await addBank();

    await expect(repository.listBanks(owner)).resolves.toHaveLength(activeBankLimit + 1);
  });

  it.each([
    ["does not exist", {}, "BANK_ITEM_NOT_FOUND"],
    ["has expired", { [itemId]: { status: "LOGIN_ERROR" } }, "BANK_ITEM_EXPIRED"],
    ["cannot be read", { [itemId]: { itemError: 500 } }, "PLUGGY_UNAVAILABLE"],
    [
      "has accounts that cannot be read",
      { [itemId]: { accountsError: 429 } },
      "PLUGGY_UNAVAILABLE",
    ],
  ])("saves nothing when the connection %s", async (_, items: Record<string, FakeItem>, code) => {
    pluggy.items = items;

    await expect(addBank()).rejects.toMatchObject({ code });
    await expect(repository.listBanks(owner)).resolves.toEqual([]);
    await expect(repository.listAccounts(owner)).resolves.toEqual([]);
  });

  it("saves nothing when Pluggy refuses the keys", async () => {
    pluggy.authError = 401;

    await expect(addBank()).rejects.toMatchObject({ code: "PLUGGY_UNAVAILABLE" });
    await expect(repository.listBanks(owner)).resolves.toEqual([]);
  });

  it.each([
    ["is not the owner", () => serviceFor("another-user")],
    ["has no credentials", () => serviceFor("")],
  ])("does not call Pluggy when the app %s", async (_, service) => {
    await expect(service().addBank(owner, { name: "Banco", itemId })).rejects.toMatchObject({
      code: "PLUGGY_NOT_CONFIGURED",
    });
    expect(pluggy.fetch).not.toHaveBeenCalled();
  });

  it("moves to the new bank an account that was in another one", async () => {
    await addBank();
    const before = await storedAccount("checking");
    await repository.updateAccount(owner, before.id, {
      displayName: "Dia a dia",
      syncEnabled: true,
    });
    pluggy.items[newItemId] = { accounts: [checking] };

    await addBank(newItemId);

    const [, newBank] = await repository.listBanks(owner);
    await expect(storedAccount("checking")).resolves.toMatchObject({
      id: before.id,
      bankId: newBank?.id,
      displayName: "Dia a dia",
      syncEnabled: true,
    });
  });

  it("says the connection was added when it happens while Pluggy is read", async () => {
    const answer = pluggy.fetch.getMockImplementation();
    pluggy.fetch.mockImplementation(async (input, init) => {
      if (String(input).includes("/accounts")) {
        await repository.createBank(
          owner,
          { id: crypto.randomUUID(), name: "Outro", pluggyItemId: itemId, syncedAt: null },
          { inserted: [], found: [], missing: [] },
        );
      }
      return answer?.(input, init) as Promise<Response>;
    });

    await expect(addBank()).rejects.toMatchObject({ code: "BANK_ALREADY_ADDED" });
    await expect(repository.listBanks(owner)).resolves.toHaveLength(1);
  });

  it("lets any other failure to write through", async () => {
    const failure = new Error("write failed");
    vi.spyOn(repository, "createBank").mockRejectedValueOnce(failure);

    await expect(addBank()).rejects.toBe(failure);
  });

  it("reports the failure to write when looking for the bank fails too", async () => {
    const failure = new Error("write failed");
    vi.spyOn(repository, "createBank").mockImplementationOnce(async () => {
      vi.spyOn(repository, "listBanks").mockRejectedValueOnce(new Error("lookup failed"));
      throw failure;
    });

    await expect(addBank()).rejects.toBe(failure);
  });
});

describe("editBank", () => {
  async function addChosenBank() {
    await addBank();
    const account = await storedAccount("checking");
    await repository.updateAccount(owner, account.id, {
      displayName: "Dia a dia",
      syncEnabled: true,
    });
    pluggy.fetch.mockClear();
    return { bank: await onlyBank(), account };
  }

  it("renames and deactivates without calling Pluggy", async () => {
    const { bank } = await addChosenBank();

    await serviceFor("another-user").editBank(owner, bank.id, {
      name: "Novo nome",
      active: false,
      itemId,
    });

    await expect(onlyBank()).resolves.toMatchObject({ name: "Novo nome", active: false });
    expect(pluggy.fetch).not.toHaveBeenCalled();
  });

  it("limits the active banks when one is activated again", async () => {
    const inactive = await addStoredBank(owner, false);
    for (let count = 0; count < activeBankLimit; count++) {
      await addStoredBank(owner);
    }

    await expect(serviceFor().editBank(owner, inactive, { active: true })).rejects.toMatchObject({
      code: "BANK_LIMIT_REACHED",
    });
  });

  it.each([
    ["the same account IDs", ["checking", "card"]],
    ["new account IDs", ["new-checking", "new-card"]],
  ])(
    "changes the connection and keeps the accounts, with %s",
    async (_, [first = "", second = ""]) => {
      const { bank, account } = await addChosenBank();
      await repository.saveBank(owner, bank.id, { status: "expired" });
      pluggy.items = {
        [newItemId]: {
          accounts: [
            { ...checking, id: first },
            { ...card, id: second },
          ],
        },
      };

      await serviceFor().editBank(owner, bank.id, { itemId: newItemId });

      await expect(onlyBank()).resolves.toMatchObject({ pluggyItemId: newItemId, status: "ok" });
      await expect(repository.listAccounts(owner)).resolves.toHaveLength(2);
      await expect(storedAccount(first)).resolves.toMatchObject({
        id: account.id,
        displayName: "Dia a dia",
        syncEnabled: true,
        missingSince: null,
      });
    },
  );

  it("does not match two cards with the same digits", async () => {
    pluggy.items[itemId] = { accounts: [card, { ...card, id: "other-card" }] };
    await addBank();
    const bank = await onlyBank();
    pluggy.items[newItemId] = {
      accounts: [
        { ...card, id: "new-card" },
        { ...card, id: "new-other-card" },
      ],
    };

    await serviceFor().editBank(owner, bank.id, { itemId: newItemId });

    const accounts = await repository.listAccounts(owner);
    expect(accounts).toHaveLength(4);
    expect(accounts.filter((account) => account.missingSince)).toHaveLength(2);
  });

  it.each([
    ["does not exist", {}, "BANK_ITEM_NOT_FOUND"],
    ["has expired", { [newItemId]: { status: "LOGIN_ERROR" } }, "BANK_ITEM_EXPIRED"],
  ])("changes nothing when the new connection %s", async (_, items, code) => {
    const { bank } = await addChosenBank();
    pluggy.items = items;

    await expect(
      serviceFor().editBank(owner, bank.id, { name: "Novo nome", itemId: newItemId }),
    ).rejects.toMatchObject({ code });
    await expect(onlyBank()).resolves.toEqual(bank);
  });

  it("refuses the connection of another bank", async () => {
    const { bank } = await addChosenBank();
    pluggy.items[newItemId] = { accounts: [] };
    await addBank(newItemId);

    await expect(
      serviceFor().editBank(owner, bank.id, { itemId: newItemId }),
    ).rejects.toMatchObject({ code: "BANK_ALREADY_ADDED" });
  });

  it("only lets the owner of the credentials change the connection", async () => {
    const { bank } = await addChosenBank();

    await expect(
      serviceFor("another-user").editBank(owner, bank.id, { itemId: newItemId }),
    ).rejects.toMatchObject({ code: "PLUGGY_NOT_CONFIGURED" });
    expect(pluggy.fetch).not.toHaveBeenCalled();
  });

  it("does not find the bank of another user, before any other answer", async () => {
    const { bank } = await addChosenBank();
    const other = await createUser();

    await expect(
      serviceFor().editBank(other, bank.id, { name: "Invadido", itemId, active: true }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(pluggy.fetch).not.toHaveBeenCalled();
    await expect(onlyBank()).resolves.toEqual(bank);
  });
});

describe("confirmChoice and readBanks", () => {
  const other: FakeAccount = { id: "digital", name: "Conta digital", number: "55555-5" };
  const sync = async (service = serviceFor()) => {
    await service.confirmChoice(owner);
    await service.readBanks(owner);
  };

  async function enable(pluggyAccountId: string) {
    const account = await storedAccount(pluggyAccountId);
    await repository.updateAccount(owner, account.id, { syncEnabled: true });
  }

  async function bankWith(pluggyItemId: string) {
    const banks = await repository.listBanks(owner);
    const bank = banks.find((item) => item.pluggyItemId === pluggyItemId);
    if (!bank) {
      throw new Error("No such bank");
    }
    return bank;
  }

  it("confirms the first choice and leaves what appears later as new", async () => {
    await addBank();
    await enable("checking");
    pluggy.items[itemId] = { accounts: [checking, card, other] };

    await sync();

    await expect(storedAccount("checking")).resolves.toMatchObject({
      reviewedAt: expect.any(Date),
    });
    await expect(storedAccount("card")).resolves.toMatchObject({ reviewedAt: expect.any(Date) });
    await expect(storedAccount("digital")).resolves.toMatchObject({
      reviewedAt: null,
      syncEnabled: false,
    });
  });

  it("only confirms when it is asked to, so that reading again does not confirm what is new", async () => {
    await addBank();
    await enable("checking");
    await serviceFor().confirmChoice(owner);
    pluggy.items[itemId] = { accounts: [checking, card, other] };

    await serviceFor().readBanks(owner);
    await serviceFor().readBanks(owner);

    await expect(storedAccount("digital")).resolves.toMatchObject({ reviewedAt: null });
  });

  it("does not confirm a first choice with every account turned off", async () => {
    await addBank();

    await sync();

    await expect(storedAccount("checking")).resolves.toMatchObject({ reviewedAt: null });
  });

  it("keeps the confirmation when Pluggy cannot be reached, without changing the banks", async () => {
    await addBank();
    await enable("checking");
    const before = await onlyBank();
    pluggy.authError = 500;

    await expect(sync()).rejects.toMatchObject({ code: "PLUGGY_UNAVAILABLE" });

    await expect(onlyBank()).resolves.toEqual(before);
    await expect(storedAccount("card")).resolves.toMatchObject({ reviewedAt: expect.any(Date) });
  });

  it("updates the banks it can read when another one fails", async () => {
    pluggy.items[newItemId] = { accounts: [other] };
    await addBank();
    await addBank(newItemId);
    const failing = await bankWith(itemId);
    pluggy.items[itemId] = { itemError: 500 };
    pluggy.items[newItemId] = { accounts: [{ ...other, name: "Conta renomeada" }] };

    await sync();

    await expect(bankWith(itemId)).resolves.toEqual({ ...failing, status: "failed" });
    const updated = await bankWith(newItemId);
    expect(updated.status).toBe("ok");
    expect(updated.syncedAt?.getTime()).toBeGreaterThanOrEqual(failing.syncedAt?.getTime() ?? 0);
    await expect(storedAccount("digital")).resolves.toMatchObject({
      originalName: "Conta renomeada",
    });
  });

  it("tells apart a connection that no longer exists", async () => {
    await addBank();
    pluggy.items = {};

    await sync();

    await expect(onlyBank()).resolves.toMatchObject({ status: "not_found" });
  });

  it.each([
    ["a login error", { status: "LOGIN_ERROR", accounts: [] }],
    ["an expired consent", { consentExpiresAt: "2000-01-01T00:00:00.000Z", accounts: [] }],
  ])("does not take the empty list of %s as accounts that are gone", async (_, item) => {
    await addBank();
    pluggy.items[itemId] = item;
    pluggy.fetch.mockClear();

    await sync();

    await expect(onlyBank()).resolves.toMatchObject({ status: "expired" });
    await expect(storedAccount("checking")).resolves.toMatchObject({ missingSince: null });
    expect(pluggy.fetch.mock.calls.map(([url]) => String(url))).not.toContainEqual(
      expect.stringContaining("/accounts"),
    );
  });

  it("marks an account that is gone and takes it back when it returns", async () => {
    await addBank();
    await enable("card");
    pluggy.items[itemId] = { accounts: [checking] };

    await sync();
    await expect(storedAccount("card")).resolves.toMatchObject({
      missingSince: expect.any(Date),
      syncEnabled: true,
    });

    pluggy.items[itemId] = { accounts: [checking, card] };
    await sync();
    await expect(storedAccount("card")).resolves.toMatchObject({
      missingSince: null,
      syncEnabled: true,
    });
  });

  it("does not read an inactive bank", async () => {
    await addBank();
    await repository.saveBank(owner, (await onlyBank()).id, { active: false });
    pluggy.fetch.mockClear();

    await sync();

    expect(pluggy.fetch).toHaveBeenCalledOnce();
  });

  it("does not duplicate a new account when two synchronizations run at once", async () => {
    await addBank();
    pluggy.items[itemId] = { accounts: [checking, card, other] };

    await Promise.all([sync(), sync()]);

    await expect(repository.listAccounts(owner)).resolves.toHaveLength(3);
  });

  it("does not read or change the banks of another user", async () => {
    await addBank();
    const stranger = await createUser();
    const strangerItemId = crypto.randomUUID();
    await repository.createBank(
      stranger,
      { id: crypto.randomUUID(), name: "Banco", pluggyItemId: strangerItemId, syncedAt: null },
      { inserted: [], found: [], missing: [] },
    );
    const before = await repository.listBanks(stranger);
    pluggy.fetch.mockClear();

    await sync();

    expect(pluggy.fetch.mock.calls.map(([url]) => String(url))).not.toContainEqual(
      expect.stringContaining(strangerItemId),
    );
    await expect(repository.listBanks(stranger)).resolves.toEqual(before);
  });

  it.each([
    ["is not the owner", () => serviceFor("another-user")],
    ["has no credentials", () => serviceFor("")],
  ])("neither calls Pluggy nor confirms anything when the app %s", async (_, service) => {
    await addBank();
    await enable("checking");
    pluggy.fetch.mockClear();

    await expect(sync(service())).rejects.toMatchObject({ code: "PLUGGY_NOT_CONFIGURED" });
    expect(pluggy.fetch).not.toHaveBeenCalled();
    await expect(storedAccount("checking")).resolves.toMatchObject({ reviewedAt: null });
  });

  it("reads all the banks without having more than six calls waiting", async () => {
    for (let added = 0; added < 14; added++) {
      await addStoredBank(owner);
    }
    let waiting = 0;
    let most = 0;
    const slow = async (input: string, init: RequestInit) => {
      most = Math.max(most, ++waiting);
      await new Promise((resolve) => setTimeout(resolve, 2));
      waiting--;
      return pluggy.fetch(input, init);
    };

    await sync(serviceFor(owner, slow));

    expect(most).toBe(6);
    // The authentication and the connection of each bank, which Pluggy does not know.
    expect(pluggy.fetch).toHaveBeenCalledTimes(15);
  });

  it("logs a failure without names, numbers, keys or what Pluggy answered", async () => {
    await addBank();
    const bank = await onlyBank();
    const lines: string[] = [];
    for (const method of ["debug", "info", "warn", "error", "log"] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => {
        lines.push(args.map(String).join(" "));
      });
    }
    vi.mocked(logger.warn).mockRestore();
    pluggy.items[itemId] = { accountsError: 500 };

    await sync();

    const output = lines.join("\n");
    expect(output).toContain(bank.id);
    expect(output).toContain("unavailable");
    for (const secret of [
      "Banco Exemplo",
      "Conta corrente",
      "12345",
      "fake-client",
      "fake-api-key",
      "Fictional failure",
      itemId,
    ]) {
      expect(output).not.toContain(secret);
    }
  });
});
