import { CalendarCheck } from "lucide-react";
import { EmptyPage } from "@/global/components/empty-page";
import { Page } from "@/global/components/page";

export function CommitmentsPage() {
  return (
    <Page title="Compromissos">
      <EmptyPage
        icon={CalendarCheck}
        title="Nenhum compromisso ainda"
        description="Cadastre contas fixas e assinaturas para saber quanto do mês já tem destino. As parcelas do cartão entram sozinhas."
      />
    </Page>
  );
}
