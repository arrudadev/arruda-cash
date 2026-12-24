import { ExternalLink, Landmark } from "lucide-react";
import { EmptyPage } from "@/global/components/empty-page";
import { Page } from "@/global/components/page";
import { buttonVariants } from "@/global/components/ui/button";

export function AccountsPage() {
  return (
    <Page title="Bancos e cartões" backTo="/more">
      <EmptyPage
        icon={Landmark}
        title="Nenhuma conta encontrada"
        description="Conecte seu banco no Meu Pluggy e adicione a conexão na configuração do app."
      >
        <a
          href="https://meu.pluggy.ai"
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: "outline" })}
        >
          <ExternalLink aria-hidden />
          Abrir o Meu Pluggy
        </a>
      </EmptyPage>
    </Page>
  );
}
