import type { Bank } from "@/features/accounts/lib/accounts";
import { plural } from "@/global/lib/plural";

export interface SyncStatus {
  state: "idle" | "running" | "finished" | "failed" | "interrupted";
  lastCompletedAt: string | null;
  added: number;
  failedAccountIds: string[];
}

export const syncQueryKey = ["sync"] as const;

export function failedBanks(banks: Bank[], { failedAccountIds }: SyncStatus) {
  return banks.filter(
    ({ active, status, accounts }) =>
      active && (status !== "ok" || accounts.some(({ id }) => failedAccountIds.includes(id))),
  );
}

export interface SyncResult {
  failed: boolean;
  title: string;
  description?: string;
}

export function describeResult(status: SyncStatus, banks: Bank[]): SyncResult {
  if (status.state === "interrupted") {
    return { failed: true, title: "A sincronização parou antes do fim. Tente de novo." };
  }
  if (status.state === "failed") {
    return {
      failed: true,
      title: "Não foi possível sincronizar. Tente de novo em alguns minutos.",
    };
  }

  const added = status.added
    ? plural(status.added, "lançamento novo", "lançamentos novos")
    : "Nenhum lançamento novo";
  const failed = failedBanks(banks, status);
  const [first] = failed;
  if (!first && !status.failedAccountIds.length) {
    return { failed: false, title: added };
  }
  const title = () => {
    if (!first) {
      return "Não foi possível atualizar algumas contas";
    }
    return failed.length === 1
      ? `Não foi possível atualizar: ${first.name}`
      : `Não foi possível atualizar ${failed.length} bancos`;
  };
  return {
    failed: true,
    title: title(),
    description: `${added}.`,
  };
}
