import type { SyncStatus } from "@/features/sync/lib/sync";

export function syncStatus(changes: Partial<SyncStatus> = {}): SyncStatus {
  return {
    state: "finished",
    lastCompletedAt: new Date().toISOString(),
    added: 0,
    failedAccountIds: [],
    ...changes,
  };
}
