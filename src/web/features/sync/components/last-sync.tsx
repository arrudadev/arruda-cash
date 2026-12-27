import { formatSyncedAt } from "@/features/accounts/lib/accounts";
import { useSync } from "../hooks/use-sync";

export function LastSync() {
  const sync = useSync();
  const completedAt = sync.data?.lastCompletedAt;

  return (
    completedAt && <p className="text-sm text-muted-foreground">{formatSyncedAt(completedAt)}</p>
  );
}
