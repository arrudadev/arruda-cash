import { describe, expect, it } from "vitest";
import type { AccountData } from "./accounts.repository";
import { reconcileAccounts } from "./reconcile-accounts";

const bankId = "bank";

function stored(id: string, changes: Partial<AccountData & { bankId: string }> = {}) {
  return {
    id,
    bankId,
    pluggyAccountId: `pluggy-${id}`,
    type: "checking" as const,
    lastDigits: "0000",
    ...changes,
  };
}

function received(pluggyAccountId: string, changes: Partial<AccountData> = {}): AccountData {
  return {
    pluggyAccountId,
    type: "checking",
    originalName: "Conta",
    lastDigits: "0000",
    ...changes,
  };
}

describe("reconcileAccounts", () => {
  it("adds what it does not know", () => {
    expect(reconcileAccounts([], [received("a")], bankId)).toEqual({
      inserted: [received("a")],
      found: [],
      missing: [],
    });
  });

  it("finds an account by its Pluggy ID", () => {
    const account = received("pluggy-1", { originalName: "Novo nome", lastDigits: "1111" });

    expect(reconcileAccounts([stored("1")], [account], bankId)).toEqual({
      inserted: [],
      found: [{ ...account, id: "1" }],
      missing: [],
    });
  });

  it("finds by its Pluggy ID an account that was in another bank", () => {
    const changes = reconcileAccounts(
      [stored("1", { bankId: "old-bank" })],
      [received("pluggy-1")],
      bankId,
    );

    expect(changes.found).toEqual([{ ...received("pluggy-1"), id: "1" }]);
  });

  it("finds an account with a new ID by its type and last digits", () => {
    expect(reconcileAccounts([stored("1")], [received("new-id")], bankId)).toEqual({
      inserted: [],
      found: [{ ...received("new-id"), id: "1" }],
      missing: [],
    });
  });

  it.each([
    ["is in another bank", { bankId: "old-bank" }, {}],
    ["has another type", {}, { type: "savings" as const }],
    ["has other digits", {}, { lastDigits: "1111" }],
    ["has no digits", { lastDigits: null }, { lastDigits: null }],
  ])("does not match by digits an account that %s", (_, storedChanges, receivedChanges) => {
    const changes = reconcileAccounts(
      [stored("1", storedChanges)],
      [received("new-id", receivedChanges)],
      bankId,
    );

    expect(changes.found).toEqual([]);
    expect(changes.inserted).toEqual([received("new-id", receivedChanges)]);
  });

  it("does not guess between two cards with the same digits", () => {
    const card = { type: "credit_card" as const };
    const cards = [stored("1", card), stored("2", card)];

    const changes = reconcileAccounts(cards, [received("x", card), received("y", card)], bankId);

    expect(changes).toEqual({
      inserted: [received("x", card), received("y", card)],
      found: [],
      missing: ["1", "2"],
    });
  });

  it("does not guess when two stored or two received accounts look the same", () => {
    const twoStored = reconcileAccounts([stored("1"), stored("2")], [received("x")], bankId);
    const twoReceived = reconcileAccounts([stored("1")], [received("x"), received("y")], bankId);

    expect(twoStored.found).toEqual([]);
    expect(twoReceived.found).toEqual([]);
  });

  it("does not match by digits an account that was already found by its ID", () => {
    const changes = reconcileAccounts(
      [stored("1")],
      [received("pluggy-1"), received("new-id")],
      bankId,
    );

    expect(changes.found).toEqual([{ ...received("pluggy-1"), id: "1" }]);
    expect(changes.inserted).toEqual([received("new-id")]);
  });

  it("marks as missing only the accounts of the bank that was read", () => {
    const accounts = [
      stored("1"),
      stored("2", { lastDigits: "1111" }),
      stored("3", { bankId: "x" }),
    ];

    const changes = reconcileAccounts(accounts, [received("pluggy-1")], bankId);

    expect(changes.missing).toEqual(["2"]);
  });

  it("marks nothing as missing when the list is empty", () => {
    expect(reconcileAccounts([stored("1")], [], bankId)).toEqual({
      inserted: [],
      found: [],
      missing: [],
    });
  });
});
