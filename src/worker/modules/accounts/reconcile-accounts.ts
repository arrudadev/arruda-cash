import type { AccountChanges, AccountData, BankAccount } from "./accounts.repository";

type StoredAccount = Pick<BankAccount, "id" | "bankId" | "pluggyAccountId" | "type" | "lastDigits">;

/**
 * Decides what reading one bank changes. `stored` has every account of the user, because an account may
 * have moved from another bank, and `received` has what Pluggy returned for this bank.
 */
export function reconcileAccounts(
  stored: StoredAccount[],
  received: AccountData[],
  bankId: string,
): AccountChanges {
  const byPluggyId = new Map(stored.map((account) => [account.pluggyAccountId, account]));
  const found: AccountChanges["found"] = [];
  const unmatched: AccountData[] = [];

  for (const account of received) {
    const match = byPluggyId.get(account.pluggyAccountId);
    if (match) {
      found.push({ ...account, id: match.id });
    } else {
      unmatched.push(account);
    }
  }

  const foundIds = new Set(found.map((account) => account.id));
  const leftovers = stored.filter(
    (account) => account.bankId === bankId && !foundIds.has(account.id),
  );
  const inserted: AccountData[] = [];

  // A renewed connection may give new IDs to the same accounts.
  for (const account of unmatched) {
    const [candidate, ...others] = leftovers.filter((leftover) => looksLike(leftover, account));
    const rivals = unmatched.filter((other) => looksLike(other, account));
    if (candidate && others.length === 0 && rivals.length === 1) {
      found.push({ ...account, id: candidate.id });
      foundIds.add(candidate.id);
    } else {
      inserted.push(account);
    }
  }

  // With an expired authorization Pluggy answers with an empty list and no error.
  const missing = received.length
    ? leftovers.filter((account) => !foundIds.has(account.id)).map((account) => account.id)
    : [];

  return { inserted, found, missing };
}

type Identity = Pick<AccountData, "type" | "lastDigits">;

function looksLike(first: Identity, second: Identity) {
  return (
    first.lastDigits !== null &&
    first.lastDigits === second.lastDigits &&
    first.type === second.type
  );
}
