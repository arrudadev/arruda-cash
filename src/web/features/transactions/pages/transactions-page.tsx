import { ArrowLeftRight } from "lucide-react";
import { Link } from "react-router";
import { EmptyPage } from "@/global/components/empty-page";
import { Page } from "@/global/components/page";
import { buttonVariants } from "@/global/components/ui/button";

export function TransactionsPage() {
  return (
    <Page title="Lançamentos">
      <EmptyPage
        icon={ArrowLeftRight}
        title="Nenhum lançamento ainda"
        description="Escolha as contas para importar até 12 meses, já com as regras aplicadas."
      >
        <Link to="/accounts" className={buttonVariants()}>
          Escolher contas
        </Link>
      </EmptyPage>
    </Page>
  );
}
