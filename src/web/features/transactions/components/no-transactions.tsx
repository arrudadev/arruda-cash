import { ArrowLeftRight, CircleCheck, EyeOff, SearchX } from "lucide-react";
import { Link } from "react-router";
import { EmptyPage } from "@/global/components/empty-page";
import { Button, buttonVariants } from "@/global/components/ui/button";
import { formatMonth } from "@/global/lib/dates";
import { plural } from "@/global/lib/plural";
import type { Search } from "../hooks/use-search";
import type { ReviewReason, TransactionType } from "../lib/transactions";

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

interface NothingFoundProps {
  search: Search;
  ignored: number;
  onClearSearch: () => void;
}

export function NothingFound({ search, ignored, onClearSearch }: NothingFoundProps) {
  const { view, reviewReason, month, accountId, text } = search.search;
  const category = view === "ignored" ? undefined : search.search.category;
  const type = view === "ignored" ? undefined : search.search.type;
  const where = {
    all: `Nada em ${formatMonth(month)}`,
    review: "Nada na revisão",
    ignored: `Nada ignorado em ${formatMonth(month)}`,
  }[view];

  if (text) {
    return (
      <EmptyPage
        icon={SearchX}
        title="Nenhum lançamento encontrado"
        description={`${where} combina com a sua busca.`}
      >
        <Button variant="outline" onClick={onClearSearch}>
          Limpar busca
        </Button>
      </EmptyPage>
    );
  }
  if (reviewReason && ![accountId, category, type].some(Boolean)) {
    const { title, description } = {
      missing: {
        title: "Nada sumiu do banco",
        description:
          "Quando o banco deixar de mostrar um lançamento, de qualquer mês, ele aparece aqui.",
      },
      uncategorized: {
        title: `Nada sem categoria em ${formatMonth(month)}`,
        description: "O que conta nesse mês já tem categoria.",
      },
    }[reviewReason];
    return (
      <EmptyPage icon={CircleCheck} title={title} description={description}>
        <Button variant="outline" onClick={search.clearFilters}>
          Limpar filtros
        </Button>
      </EmptyPage>
    );
  }
  if (accountId || category || type) {
    return (
      <EmptyPage
        icon={SearchX}
        title={filteredTitle(accountId, category, type, reviewReason)}
        description={
          view === "review" && !reviewReason && !category && !type
            ? "Ela não tem nada para revisar."
            : `${where}.`
        }
      >
        <Button variant="outline" onClick={search.clearFilters}>
          Limpar filtros
        </Button>
      </EmptyPage>
    );
  }
  if (view === "ignored") {
    return (
      <EmptyPage
        icon={EyeOff}
        title={where}
        description="O que você marcar para não contar nos totais aparece aqui."
      />
    );
  }
  if (view === "review") {
    return (
      <EmptyPage
        icon={CircleCheck}
        title="Nada para revisar"
        description={`Aparecem aqui os lançamentos sem categoria de ${formatMonth(month)} e os que o banco deixar de mostrar, de qualquer mês.`}
      />
    );
  }
  return ignored > 0 ? (
    <EmptyPage
      icon={EyeOff}
      title={`Nada nos gastos de ${formatMonth(month)}`}
      description={`${plural(ignored, "lançamento desse mês está", "lançamentos desse mês estão")} na aba Ignorados.`}
    >
      <Button variant="outline" onClick={() => search.setView("ignored")}>
        Ver ignorados
      </Button>
    </EmptyPage>
  ) : (
    <EmptyPage
      icon={ArrowLeftRight}
      title={`Nenhum lançamento em ${formatMonth(month)}`}
      description="Escolha outro mês para ver os lançamentos dele."
    />
  );
}

const typeTitles: Record<TransactionType, string> = {
  everyday: "Nenhum lançamento do dia a dia",
  commitments: "Nenhum lançamento de compromisso",
  installments: "Nenhuma parcela",
  no_installments: "Nenhum lançamento sem parcelas",
};

function filteredTitle(
  accountId: string | undefined,
  category: string | undefined,
  type: TransactionType | undefined,
  reviewReason: ReviewReason | undefined,
) {
  if ([accountId, category, type, reviewReason].filter(Boolean).length > 1) {
    return "Nenhum lançamento com esses filtros";
  }
  if (type) {
    return typeTitles[type];
  }
  if (category) {
    return category === "none"
      ? "Nenhum lançamento sem categoria"
      : "Nenhum lançamento nesta categoria";
  }
  return "Nenhum lançamento nesta conta";
}
