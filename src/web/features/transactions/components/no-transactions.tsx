import { ArrowLeftRight, CircleCheck, SearchX } from "lucide-react";
import { Link } from "react-router";
import { EmptyPage } from "@/global/components/empty-page";
import { Button, buttonVariants } from "@/global/components/ui/button";
import type { Search } from "../hooks/use-search";
import { formatMonth } from "../lib/dates";

export function NeverImported({ syncing }: { syncing: boolean }) {
  return (
    <EmptyPage
      icon={ArrowLeftRight}
      title="Nenhum lançamento ainda"
      description={
        syncing
          ? "Eles aparecem aqui quando a sincronização terminar."
          : "Escolha as contas para importar até 12 meses."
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

/** Why the list is empty when there is something in other months, accounts or searches. */
export function NothingFound({ search }: { search: Search }) {
  const { view, month, accountId, text } = search.search;
  const where = view === "review" ? "Nada na revisão" : `Nada em ${formatMonth(month)}`;

  if (text) {
    return (
      <EmptyPage
        icon={SearchX}
        title="Nenhum lançamento encontrado"
        description={`${where} combina com a sua busca.`}
      >
        <Button variant="outline" onClick={search.clearText}>
          Limpar busca
        </Button>
      </EmptyPage>
    );
  }
  if (accountId) {
    return (
      <EmptyPage
        icon={SearchX}
        title="Nenhum lançamento nesta conta"
        description={view === "review" ? "Ela não tem nada para revisar." : `${where}.`}
      >
        <Button variant="outline" onClick={search.clearFilters}>
          Limpar filtros
        </Button>
      </EmptyPage>
    );
  }
  return view === "review" ? (
    <EmptyPage
      icon={CircleCheck}
      title="Nada para revisar"
      description="Quando o banco deixar de mostrar um lançamento, ele aparece aqui."
    />
  ) : (
    <EmptyPage
      icon={ArrowLeftRight}
      title={`Nenhum lançamento em ${formatMonth(month)}`}
      description="Escolha outro mês para ver os lançamentos dele."
    />
  );
}
