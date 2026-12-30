export type AccountType = "checking" | "savings" | "credit_card";

export interface Account {
  id: string;
  originalName: string;
  displayName: string | null;
  type: AccountType;
  lastDigits: string | null;
  syncEnabled: boolean;
  isNew: boolean;
  isMissing: boolean;
}

export interface Bank {
  id: string;
  name: string;
  itemId: string;
  active: boolean;
  status: "ok" | "expired" | "not_found" | "failed";
  accounts: Account[];
}

export interface AccountsOverview {
  canSync: boolean;
  firstChoice: boolean;
  banks: Bank[];
}

export const accountsQueryKey = ["accounts"] as const;

export const typeLabels: Record<AccountType, string> = {
  checking: "Conta corrente",
  savings: "Poupança",
  credit_card: "Cartão de crédito",
};

export const bankProblems: Record<Exclude<Bank["status"], "ok">, string> = {
  expired: "A autorização venceu. Renove no Meu Pluggy.",
  not_found: "Não encontramos essa conexão. Confira o ID deste banco.",
  failed: "Não foi possível atualizar este banco.",
};

// Starting confirms the choice of accounts, which has to be made on their page.
export function canStartSync(overview: AccountsOverview | undefined) {
  return !!overview?.canSync && !overview.firstChoice && overview.banks.length > 0;
}

export function nameOf(account: Account) {
  return account.displayName ?? account.originalName;
}

/** With the ones that are missing, which may have transactions already imported. */
export function enabledAccountsByBank(banks: Bank[]) {
  return banks
    .filter((bank) => bank.active)
    .map((bank) => ({ ...bank, accounts: bank.accounts.filter(({ syncEnabled }) => syncEnabled) }))
    .filter((bank) => bank.accounts.length);
}

export function syncingAccounts(banks: Bank[]) {
  return enabledAccountsByBank(banks)
    .flatMap((bank) => bank.accounts)
    .filter((account) => !account.isMissing);
}

export function findAccount(overview: AccountsOverview, id: string) {
  return overview.banks.flatMap((bank) => bank.accounts).find((account) => account.id === id);
}

export function changeAccount(
  overview: AccountsOverview,
  id: string,
  changes: Partial<Account>,
): AccountsOverview {
  return {
    ...overview,
    banks: overview.banks.map((bank) => ({
      ...bank,
      accounts: bank.accounts.map((account) =>
        account.id === id ? { ...account, ...changes } : account,
      ),
    })),
  };
}

export function formatSyncedAt(iso: string, now = new Date()) {
  const date = new Date(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const twoDigits = (value: number) => String(value).padStart(2, "0");

  const day = () => {
    if (date.toDateString() === now.toDateString()) {
      return "hoje";
    }
    if (date.toDateString() === yesterday.toDateString()) {
      return "ontem";
    }
    return `em ${twoDigits(date.getDate())}/${twoDigits(date.getMonth() + 1)}`;
  };

  return `Sincronizado ${day()} às ${date.getHours()}h${twoDigits(date.getMinutes())}`;
}
