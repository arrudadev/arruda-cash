import { CircleAlert, RefreshCw } from "lucide-react";
import { PluggyLink } from "@/features/accounts/components/pluggy-link";
import { type Bank, bankProblems } from "@/features/accounts/lib/accounts";
import { useSync } from "@/features/sync/hooks/use-sync";
import { failedBanks } from "@/features/sync/lib/sync";
import { Notice } from "@/global/components/notice";

const incomplete = "Pode faltar algum lançamento. Tente de novo em alguns minutos.";

export function SyncNotices({ banks }: { banks: Bank[] }) {
  const { data: status } = useSync();

  if (status?.state === "running") {
    return (
      <div role="status">
        <Notice
          icon={RefreshCw}
          title="Sincronizando"
          description="Você pode continuar usando o app. A lista é atualizada no fim."
        />
      </div>
    );
  }
  return (
    status &&
    failedBanks(banks, status).map((bank) => (
      <Notice
        key={bank.id}
        icon={CircleAlert}
        title={`Não foi possível atualizar o ${bank.name}`}
        description={
          bank.status === "ok" || bank.status === "failed" ? incomplete : bankProblems[bank.status]
        }
      >
        {bank.status === "expired" && <PluggyLink />}
      </Notice>
    ))
  );
}
