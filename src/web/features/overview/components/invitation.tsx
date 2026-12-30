import { LayoutDashboard } from "lucide-react";
import { Link } from "react-router";
import { EmptyPage } from "@/global/components/empty-page";
import { buttonVariants } from "@/global/components/ui/button";

export function Invitation({ syncing }: { syncing: boolean }) {
  return (
    <EmptyPage
      icon={LayoutDashboard}
      title="Suas despesas aparecem aqui"
      description={
        syncing
          ? "Elas aparecem quando a sincronização terminar."
          : "Escolha as contas que o app deve acompanhar para ver quanto você gastou e em quê."
      }
    >
      {!syncing && (
        <Link to="/accounts" className={buttonVariants()}>
          Escolher contas
        </Link>
      )}
    </EmptyPage>
  );
}
