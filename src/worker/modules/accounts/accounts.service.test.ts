import { env } from "cloudflare:workers";
import { PluggyClient } from "@worker/modules/pluggy/pluggy.client";
import { PluggyService } from "@worker/modules/pluggy/pluggy.service";
import { createDatabase } from "@worker/platform/database/database";
import { describe, expect, it } from "vitest";
import { createUser } from "../../../../test/worker/create-user";
import { fakePluggy } from "../../../../test/worker/fake-pluggy";
import { type AccountData, AccountsRepository } from "./accounts.repository";
import { AccountsService } from "./accounts.service";

const repository = new AccountsRepository(createDatabase(env.DB));

function serviceFor(ownerUserId?: string) {
  const client = new PluggyClient({
    clientId: "fake-client-id",
    clientSecret: "fake-client-secret",
    fetch: fakePluggy().fetch,
  });
  return new AccountsService(
    repository,
    new PluggyService(ownerUserId ? { userId: ownerUserId, client } : undefined),
  );
}

function received(originalName: string, changes: Partial<AccountData> = {}): AccountData {
  return {
    pluggyAccountId: crypto.randomUUID(),
    type: "checking",
    originalName,
    lastDigits: "0000",
    ...changes,
  };
}

async function addBank(userId: string, accounts: AccountData[]) {
  const id = crypto.randomUUID();
  await repository.createBank(
    userId,
    { id, name: "Banco Exemplo", pluggyItemId: crypto.randomUUID(), syncedAt: null },
    { inserted: accounts, found: [], missing: [] },
  );
  return id;
}

async function accountsOf(userId: string) {
  const { banks } = await serviceFor().list(userId);
  return banks.flatMap((bank) => bank.accounts);
}

async function accountNamed(userId: string, originalName: string) {
  const account = (await accountsOf(userId)).find((item) => item.originalName === originalName);
  if (!account) {
    throw new Error(`No account named ${originalName}`);
  }
  return account;
}

const reviewedAt = async (userId: string, originalName: string) =>
  (await repository.listAccounts(userId)).find((item) => item.originalName === originalName)
    ?.reviewedAt;

describe("list", () => {
  it("describes the banks and their accounts, without the Pluggy account IDs", async () => {
    const userId = await createUser();
    const bankId = await addBank(userId, [received("Conta corrente")]);

    const overview = await serviceFor(userId).list(userId);

    expect(overview).toEqual({
      canSync: true,
      firstChoice: true,
      banks: [
        {
          id: bankId,
          name: "Banco Exemplo",
          itemId: expect.any(String),
          active: true,
          status: "ok",
          accounts: [
            {
              id: expect.any(String),
              originalName: "Conta corrente",
              displayName: null,
              type: "checking",
              lastDigits: "0000",
              syncEnabled: false,
              isNew: false,
              isMissing: false,
            },
          ],
        },
      ],
    });
  });

  it("is empty for a user without banks", async () => {
    const userId = await createUser();

    await expect(serviceFor(userId).list(userId)).resolves.toEqual({
      canSync: true,
      firstChoice: false,
      banks: [],
    });
  });

  it("only lets the owner of the credentials sync", async () => {
    const userId = await createUser();

    await expect(serviceFor("another-user").list(userId)).resolves.toMatchObject({
      canSync: false,
    });
    await expect(serviceFor().list(userId)).resolves.toMatchObject({ canSync: false });
  });

  it("orders checking accounts, cards and savings, then by the name shown", async () => {
    const userId = await createUser();
    await addBank(userId, [
      received("Poupança", { type: "savings" }),
      received("Cartão", { type: "credit_card" }),
      received("Zeta"),
      received("Ômega"),
      received("Beta"),
    ]);
    const zeta = await accountNamed(userId, "Zeta");
    await serviceFor().update(userId, zeta.id, { displayName: "Alfa" });

    const names = (await accountsOf(userId)).map((account) => account.originalName);

    expect(names).toEqual(["Zeta", "Beta", "Ômega", "Cartão", "Poupança"]);
  });

  it("points out new and missing accounts after the first choice", async () => {
    const userId = await createUser();
    const bankId = await addBank(userId, [received("Antiga"), received("Sumida")]);
    await repository.reviewAccounts(userId, new Date(1000));
    const gone = await accountNamed(userId, "Sumida");
    await repository.saveBank(
      userId,
      bankId,
      {},
      {
        inserted: [received("Nova")],
        found: [],
        missing: [gone.id],
      },
    );

    const accounts = await accountsOf(userId);

    expect(accounts.map((item) => [item.originalName, item.isNew, item.isMissing])).toEqual([
      ["Antiga", false, false],
      ["Nova", true, false],
      ["Sumida", false, true],
    ]);
  });
});

describe("listIdsByName", () => {
  it("gives the IDs in the order of the names that the user sees, of the user alone", async () => {
    const [userId, other] = [await createUser(), await createUser()];
    await addBank(userId, [received("Zeta"), received("Órbita", { type: "credit_card" })]);
    await addBank(userId, [received("Aaa"), received("Poupança", { type: "savings" })]);
    await addBank(other, [received("Bbb")]);
    const [zeta, orbit, renamed, savings] = await Promise.all(
      ["Zeta", "Órbita", "Aaa", "Poupança"].map((name) => accountNamed(userId, name)),
    );
    // Off, and still of transactions that may have been imported.
    await serviceFor().update(userId, savings?.id ?? "", { syncEnabled: false });
    await serviceFor().update(userId, renamed?.id ?? "", { displayName: "Reserva" });

    await expect(serviceFor().listIdsByName(userId)).resolves.toEqual(
      [orbit, savings, renamed, zeta].map((account) => account?.id),
    );
  });
});

describe("listIdsByName, of names that are alike", () => {
  async function idsByOriginalName(userId: string) {
    const accounts = await repository.listAccounts(userId);
    return new Map(accounts.map(({ originalName, id }) => [originalName, id]));
  }

  it("compares their numbers as numbers", async () => {
    const userId = await createUser();
    await addBank(userId, [received("Cartão 10"), received("Cartão 2")]);
    const ids = await idsByOriginalName(userId);

    await expect(serviceFor().listIdsByName(userId)).resolves.toEqual([
      ids.get("Cartão 2"),
      ids.get("Cartão 10"),
    ]);
  });

  it("orders the equal ones by ID, whatever the order that they are read in", async () => {
    const userId = await createUser();
    for (let index = 0; index < 6; index++) {
      await addBank(userId, [received("Conta corrente")]);
    }
    const ids = (await repository.listAccounts(userId)).map(({ id }) => id);

    await expect(serviceFor().listIdsByName(userId)).resolves.toEqual(ids.toSorted());
  });
});

describe("listToImport", () => {
  async function turnOn(userId: string) {
    for (const { id } of await repository.listAccounts(userId)) {
      await repository.updateAccount(userId, id, { syncEnabled: true });
    }
  }

  it("lists the accounts turned on, with what is needed to read them", async () => {
    const userId = await createUser();
    const card = received("Cartão", { type: "credit_card" });
    await addBank(userId, [card]);
    await turnOn(userId);
    await addBank(userId, [received("Desligada")]);

    await expect(serviceFor().listToImport(userId)).resolves.toEqual([
      { id: expect.any(String), pluggyAccountId: card.pluggyAccountId, type: "credit_card" },
    ]);
  });

  it.each([
    ["is inactive", { active: false }],
    ["has expired", { status: "expired" }],
    ["could not be read", { status: "failed" }],
  ] as const)("leaves out the accounts of a bank that %s", async (_, changes) => {
    const userId = await createUser();
    const bankId = await addBank(userId, [received("Conta corrente")]);
    await turnOn(userId);
    await repository.saveBank(userId, bankId, changes);

    await expect(serviceFor().listToImport(userId)).resolves.toEqual([]);
  });

  it("leaves out an account that is gone", async () => {
    const userId = await createUser();
    const bankId = await addBank(userId, [received("Conta corrente")]);
    await turnOn(userId);
    const missing = (await repository.listAccounts(userId)).map(({ id }) => id);
    await repository.saveBank(userId, bankId, {}, { inserted: [], found: [], missing });

    await expect(serviceFor().listToImport(userId)).resolves.toEqual([]);
  });

  it("does not list the accounts of another user", async () => {
    const [userId, other] = [await createUser(), await createUser()];
    await addBank(other, [received("Conta corrente")]);
    await turnOn(other);

    await expect(serviceFor().listToImport(userId)).resolves.toEqual([]);
  });
});

describe("update", () => {
  it("renames the account and goes back to the name of the bank", async () => {
    const userId = await createUser();
    await addBank(userId, [received("Conta corrente")]);
    const { id } = await accountNamed(userId, "Conta corrente");

    await serviceFor().update(userId, id, { displayName: "Dia a dia" });
    await expect(accountsOf(userId)).resolves.toMatchObject([{ displayName: "Dia a dia" }]);

    await serviceFor().update(userId, id, { displayName: null });
    await expect(accountsOf(userId)).resolves.toMatchObject([{ displayName: null }]);
  });

  it("does not count as a decision during the first choice", async () => {
    const userId = await createUser();
    await addBank(userId, [received("Conta corrente")]);
    const { id } = await accountNamed(userId, "Conta corrente");

    await serviceFor().update(userId, id, { syncEnabled: true });

    await expect(reviewedAt(userId, "Conta corrente")).resolves.toBeNull();
    await expect(accountsOf(userId)).resolves.toMatchObject([{ syncEnabled: true }]);
  });

  it("counts as a decision about a new account, once", async () => {
    const userId = await createUser();
    const bankId = await addBank(userId, [received("Antiga")]);
    await repository.reviewAccounts(userId, new Date(1000));
    await repository.saveBank(
      userId,
      bankId,
      {},
      {
        inserted: [received("Nova")],
        found: [],
        missing: [],
      },
    );
    const { id } = await accountNamed(userId, "Nova");

    await serviceFor().update(userId, id, { syncEnabled: true });
    const decidedAt = await reviewedAt(userId, "Nova");
    await serviceFor().update(userId, id, { syncEnabled: false });

    expect(decidedAt).toEqual(expect.any(Date));
    await expect(reviewedAt(userId, "Nova")).resolves.toEqual(decidedAt);
    await expect(accountNamed(userId, "Nova")).resolves.toMatchObject({ isNew: false });
  });

  it("does not find the account of another user", async () => {
    const [owner, other] = [await createUser(), await createUser()];
    await addBank(owner, [received("Conta corrente")]);
    const { id } = await accountNamed(owner, "Conta corrente");

    await expect(serviceFor().update(other, id, { syncEnabled: true })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(accountsOf(owner)).resolves.toMatchObject([{ syncEnabled: false }]);
  });
});
