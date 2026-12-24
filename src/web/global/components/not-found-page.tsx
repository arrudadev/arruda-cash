import { SearchX } from "lucide-react";
import { Link } from "react-router";
import { EmptyPage } from "@/global/components/empty-page";
import { buttonVariants } from "@/global/components/ui/button";

export function NotFoundPage() {
  return (
    <main className="flex min-h-svh flex-col p-4 md:p-8">
      <EmptyPage
        icon={SearchX}
        heading="h1"
        title="Página não encontrada"
        description="O endereço pode ter mudado ou estar incompleto."
      >
        <Link to="/" className={buttonVariants()}>
          Ir para a Visão geral
        </Link>
      </EmptyPage>
    </main>
  );
}
