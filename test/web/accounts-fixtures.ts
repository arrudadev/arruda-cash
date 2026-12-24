import type { Account, AccountsOverview, Bank } from "@/features/accounts/lib/accounts";

export function account(changes: Partial<Account> = {}): Account {
  return {
    id: "account-1",
    originalName: "Conta corrente",
    displayName: null,
    type: "checking",
    lastDigits: "0000",
    syncEnabled: true,
    isNew: false,
    isMissing: false,
    ...changes,
  };
}

export function bank(changes: Partial<Bank> = {}): Bank {
  return {
    id: "bank-1",
    name: "Banco Exemplo",
    itemId: "11111111-1111-4111-8111-111111111111",
    active: true,
    status: "ok",
    accounts: [
      account(),
      account({
        id: "account-2",
        originalName: "Cartão 0000",
        type: "credit_card",
      }),
      account({
        id: "account-3",
        originalName: "Poupança",
        type: "savings",
        syncEnabled: false,
      }),
    ],
    ...changes,
  };
}

export function overview(changes: Partial<AccountsOverview> = {}): AccountsOverview {
  return {
    canSync: true,
    firstChoice: false,
    lastSyncedAt: new Date().toISOString(),
    banks: [bank()],
    ...changes,
  };
}
