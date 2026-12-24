import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { describe, expect, it } from "vitest";
import { createUser } from "../../../../test/worker/create-user";
import { type AccountData, AccountsRepository, type NewBank } from "./accounts.repository";

const repository = new AccountsRepository(createDatabase(env.DB));

function newBank(changes: Partial<NewBank> = {}): NewBank {
  return {
    id: crypto.randomUUID(),
    name: "Banco Exemplo",
    pluggyItemId: crypto.randomUUID(),
    syncedAt: new Date("2025-01-01T12:00:00Z"),
    ...changes,
  };
}

function received(changes: Partial<AccountData> = {}): AccountData {
  return {
    pluggyAccountId: crypto.randomUUID(),
    type: "checking",
    originalName: "Conta corrente",
    lastDigits: "0000",
    ...changes,
  };
}

async function createBankWith(userId: string, ...accounts: AccountData[]) {
  const bank = newBank();
  await repository.createBank(userId, bank, { inserted: accounts, found: [], missing: [] });
  return bank;
}

/** A user with one bank and one account, and a second user with nothing. */
async function scenario() {
  const [owner, other] = [await createUser(), await createUser()];
  const bank = await createBankWith(owner, received());
  const [account] = await repository.listAccounts(owner);
  if (!account) {
    throw new Error("The account was not created");
  }
  return { owner, other, bank, account };
}

const snapshot = async (userId: string) => ({
  banks: await repository.listBanks(userId),
  accounts: await repository.listAccounts(userId),
});

describe("listBanks", () => {
  it("returns the banks of the user in the order they were added", async () => {
    const owner = await createUser();
    const first = await createBankWith(owner);
    await env.DB.prepare("UPDATE bank SET created_at = created_at - 1000 WHERE id = ?")
      .bind(first.id)
      .run();
    const second = await createBankWith(owner);

    await expect(repository.listBanks(owner)).resolves.toEqual([
      { ...first, active: true, status: "ok" },
      { ...second, active: true, status: "ok" },
    ]);
  });

  it("does not return the banks of another user", async () => {
    const { other } = await scenario();

    await expect(repository.listBanks(other)).resolves.toEqual([]);
  });
});

describe("listAccounts", () => {
  it("does not return the accounts of another user", async () => {
    const { other } = await scenario();

    await expect(repository.listAccounts(other)).resolves.toEqual([]);
  });
});

describe("createBank", () => {
  it("saves new accounts turned off and not yet reviewed", async () => {
    const owner = await createUser();
    const account = received();

    const bank = await createBankWith(owner, account);

    await expect(repository.listAccounts(owner)).resolves.toEqual([
      {
        ...account,
        id: expect.any(String),
        bankId: bank.id,
        displayName: null,
        syncEnabled: false,
        reviewedAt: null,
        missingSince: null,
      },
    ]);
  });

  it("does not add anything to the lists of another user", async () => {
    const { other } = await scenario();

    await expect(snapshot(other)).resolves.toEqual({ banks: [], accounts: [] });
  });

  it("lets two users add the same connection and accounts", async () => {
    const [first, second] = [await createUser(), await createUser()];
    const account = received();
    const pluggyItemId = crypto.randomUUID();

    for (const userId of [first, second]) {
      await repository.createBank(userId, newBank({ pluggyItemId }), {
        inserted: [account],
        found: [],
        missing: [],
      });
    }

    await expect(repository.listAccounts(first)).resolves.toHaveLength(1);
    await expect(repository.listAccounts(second)).resolves.toHaveLength(1);
  });

  it("saves neither the bank nor the accounts when one of the writes fails", async () => {
    const { owner, bank } = await scenario();

    await expect(
      repository.createBank(owner, newBank({ pluggyItemId: bank.pluggyItemId }), {
        inserted: [received()],
        found: [],
        missing: [],
      }),
    ).rejects.toThrow();

    await expect(repository.listBanks(owner)).resolves.toHaveLength(1);
    await expect(repository.listAccounts(owner)).resolves.toHaveLength(1);
  });

  it("keeps one of two accounts with the same Pluggy ID", async () => {
    const owner = await createUser();
    const account = received();

    await createBankWith(owner, account, account);

    await expect(repository.listAccounts(owner)).resolves.toHaveLength(1);
  });
});

describe("saveBank", () => {
  it("changes the bank", async () => {
    const { owner, bank } = await scenario();

    const saved = await repository.saveBank(owner, bank.id, { name: "Novo nome", active: false });

    expect(saved).toBe(true);
    await expect(repository.listBanks(owner)).resolves.toMatchObject([
      { name: "Novo nome", active: false },
    ]);
  });

  it("updates, adds and marks accounts without touching what the user chose", async () => {
    const { owner, bank, account } = await scenario();
    await repository.updateAccount(owner, account.id, {
      displayName: "Minha conta",
      syncEnabled: true,
    });
    const renamed = received({ originalName: "Conta digital" });

    await repository.saveBank(
      owner,
      bank.id,
      { status: "ok" },
      {
        inserted: [received()],
        found: [{ ...renamed, id: account.id }],
        missing: [],
      },
    );
    await repository.saveBank(
      owner,
      bank.id,
      { status: "ok" },
      {
        inserted: [],
        found: [],
        missing: [account.id],
      },
    );

    const accounts = await repository.listAccounts(owner);
    expect(accounts).toHaveLength(2);
    expect(accounts.find(({ id }) => id === account.id)).toMatchObject({
      ...renamed,
      displayName: "Minha conta",
      syncEnabled: true,
      missingSince: expect.any(Date),
    });
  });

  it("keeps the date since an account is missing, and clears it when it comes back", async () => {
    const { owner, bank, account } = await scenario();
    await repository.saveBank(
      owner,
      bank.id,
      { status: "ok" },
      {
        inserted: [],
        found: [],
        missing: [account.id],
      },
    );
    await env.DB.prepare("UPDATE bank_account SET missing_since = 1000 WHERE id = ?")
      .bind(account.id)
      .run();

    await repository.saveBank(
      owner,
      bank.id,
      { status: "ok" },
      {
        inserted: [],
        found: [],
        missing: [account.id],
      },
    );
    await expect(repository.listAccounts(owner)).resolves.toMatchObject([
      { missingSince: new Date(1000) },
    ]);

    await repository.saveBank(
      owner,
      bank.id,
      { status: "ok" },
      {
        inserted: [],
        found: [account],
        missing: [],
      },
    );
    await expect(repository.listAccounts(owner)).resolves.toMatchObject([{ missingSince: null }]);
  });

  it("does not change the bank of another user", async () => {
    const { owner, other, bank } = await scenario();
    const before = await snapshot(owner);

    const saved = await repository.saveBank(other, bank.id, { name: "Invadido" });

    expect(saved).toBe(false);
    await expect(snapshot(owner)).resolves.toEqual(before);
  });

  it("does not change the accounts of another user", async () => {
    const { owner, other, account } = await scenario();
    const ownBank = await createBankWith(other);
    const before = await snapshot(owner);

    await repository.saveBank(
      other,
      ownBank.id,
      { status: "ok" },
      {
        inserted: [],
        found: [{ ...received(), id: account.id }],
        missing: [account.id],
      },
    );

    await expect(snapshot(owner)).resolves.toEqual(before);
    await expect(repository.listAccounts(other)).resolves.toEqual([]);
  });

  it("refuses to put an account in the bank of another user", async () => {
    const { owner, other, bank } = await scenario();

    await expect(
      repository.saveBank(
        other,
        bank.id,
        { status: "ok" },
        {
          inserted: [received()],
          found: [],
          missing: [],
        },
      ),
    ).rejects.toThrow();

    await expect(repository.listAccounts(other)).resolves.toEqual([]);
    await expect(repository.listAccounts(owner)).resolves.toHaveLength(1);
  });
});

describe("updateAccount", () => {
  it("changes the account", async () => {
    const { owner, account } = await scenario();

    const updated = await repository.updateAccount(owner, account.id, { syncEnabled: true });

    expect(updated).toBe(true);
    await expect(repository.listAccounts(owner)).resolves.toMatchObject([{ syncEnabled: true }]);
  });

  it("does not change the account of another user", async () => {
    const { owner, other, account } = await scenario();
    const before = await snapshot(owner);

    const updated = await repository.updateAccount(other, account.id, { displayName: "Invadida" });

    expect(updated).toBe(false);
    await expect(snapshot(owner)).resolves.toEqual(before);
  });
});

describe("reviewAccounts", () => {
  it("dates the accounts that were not reviewed, and only those", async () => {
    const { owner, account } = await scenario();
    await repository.updateAccount(owner, account.id, { reviewedAt: new Date(1000) });
    await createBankWith(owner, received());

    await repository.reviewAccounts(owner, new Date(2000));

    const accounts = await repository.listAccounts(owner);
    expect(accounts.map(({ reviewedAt }) => reviewedAt?.getTime()).sort()).toEqual([1000, 2000]);
  });

  it("does not review the accounts of another user", async () => {
    const { owner, other } = await scenario();

    await repository.reviewAccounts(other, new Date(2000));

    await expect(repository.listAccounts(owner)).resolves.toMatchObject([{ reviewedAt: null }]);
  });
});
