import { LayoutDashboard } from "lucide-react";
import { Link } from "react-router";
import { EmptyPage } from "@/global/components/empty-page";
import { Page } from "@/global/components/page";
import { buttonVariants } from "@/global/components/ui/button";

export function OverviewPage() {
  return (
    <Page title="Visão geral">
      <EmptyPage
        icon={LayoutDashboard}
        title="Suas despesas aparecem aqui"
        description="Escolha as contas que o app deve acompanhar para ver quanto você gastou e em quê."
      >
        <Link to="/accounts" className={buttonVariants()}>
          Escolher contas
        </Link>
      </EmptyPage>
    </Page>
  );
}
