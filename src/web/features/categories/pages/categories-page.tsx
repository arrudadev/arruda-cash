import { Tags } from "lucide-react";
import { EmptyPage } from "@/global/components/empty-page";
import { Page } from "@/global/components/page";

export function CategoriesPage() {
  return (
    <Page title="Categorias e regras" backTo="/more">
      <EmptyPage
        icon={Tags}
        title="Nenhuma regra ainda"
        description="Uma regra categoriza sozinha o que se repete. Você também pode criar uma ao corrigir um lançamento."
      />
    </Page>
  );
}
