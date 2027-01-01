import { cn } from "cn";
import { CalendarCheck } from "lucide-react";
import { useState } from "react";
import { useAccounts } from "@/features/accounts/hooks/use-accounts";
import { useImportStart } from "@/features/accounts/hooks/use-import-start";
import { useCategories } from "@/features/categories/hooks/use-categories";
import {
  type Opened,
  TransactionPanel,
} from "@/features/transactions/components/transaction-panel";
import { EmptyPage } from "@/global/components/empty-page";
import { ListFrame } from "@/global/components/list-frame";
import { LoadError } from "@/global/components/load-error";
import { MonthNavigator } from "@/global/components/month-navigator";
import { Page } from "@/global/components/page";
import { Badge } from "@/global/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/global/components/ui/tabs";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { useListView } from "@/global/hooks/use-list-view";
import { formatMonthName } from "@/global/lib/dates";
import { money } from "@/global/lib/money";
import { plural } from "@/global/lib/plural";
import { CommitmentList } from "../components/commitment-list";
import { CommitmentPanel, type OpenedCommitment } from "../components/commitment-panel";
import { CommitmentsSkeleton } from "../components/commitments-skeleton";
import { CommittedTotal } from "../components/committed-total";
import { NewCommitmentButton } from "../components/new-commitment-button";
import { useCommitments } from "../hooks/use-commitments";
import { useMonthAndTab } from "../hooks/use-month-and-tab";
import {
  byDueDayAndName,
  type CommitmentRow,
  type CommitmentTab,
  groupRows,
  sections,
  sortColumns,
  sumOf,
} from "../lib/commitments";

export function CommitmentsPage() {
  const isMobile = useIsMobile();
  const { month, tab, setMonth, setTab } = useMonthAndTab();
  const commitments = useCommitments(month);
  // What the panel of an installment needs.
  const accounts = useAccounts();
  const categories = useCategories();
  const importStart = useImportStart();
  const [editing, setEditing] = useState<{ opened: Opened; open: boolean }>();
  const [panel, setPanel] = useState<{ opened: OpenedCommitment; open: boolean }>();
  const { data } = commitments;
  const updating = commitments.isPlaceholderData;
  // What the header counts is not of the month being loaded.
  const counted = updating ? undefined : data;

  const addedKind = tab === "all" || tab === "installments" ? "fixed_bill" : tab;
  const add = () => setPanel({ opened: { kind: addedKind }, open: true });
  function edit({ commitment, installment }: CommitmentRow) {
    if (commitment) {
      setPanel({ opened: { commitment, kind: commitment.kind }, open: true });
    } else if (installment) {
      setEditing({ opened: { transaction: installment }, open: true });
    }
  }

  const queries = [commitments, accounts, categories];
  const failed = queries.some((query) => !query.data && query.isError);

  const groups = groupRows(data);
  const monthRows = groups.flatMap((group) => group.rows);
  const tabRows = groups
    .filter((group) => tab === "all" || tab === group.key)
    .flatMap((group) => group.rows)
    .toSorted(byDueDayAndName);
  const view = useListView({
    items: tabRows,
    searchedTexts: ({ name }) => [name],
    columns: sortColumns,
    waiting: !data || updating,
  });
  const noun = tab === "all" ? (["compromisso", "compromissos"] as const) : sections[tab].noun;

  function placeholder() {
    // An empty list of the month shown before says nothing about the one being loaded.
    if (!data || !accounts.data || !categories.data || (updating && !tabRows.length)) {
      return <CommitmentsSkeleton />;
    }
    if (tabRows.length) {
      return undefined;
    }
    if (!monthRows.length) {
      return (
        <EmptyPage
          icon={CalendarCheck}
          title={`Nenhum compromisso em ${formatMonthName(month)}`}
          description="Escolha outro mês para ver os dele, ou cadastre um que valha neste."
        />
      );
    }
    // Every tab but the one of all, which is only empty when the month is.
    const section = sections[tab === "all" ? "fixed_bill" : tab];
    return (
      <EmptyPage
        icon={CalendarCheck}
        title={`${section.none} em ${formatMonthName(month)}`}
        description={section.hint}
      />
    );
  }

  function body() {
    if (data && !data.hasAny && !data.installments.length) {
      return (
        <EmptyPage
          icon={CalendarCheck}
          title="Nenhum compromisso ainda"
          description="Cadastre contas fixas e assinaturas para saber quanto do mês já tem destino. As parcelas do cartão entram sozinhas."
        />
      );
    }
    if (failed) {
      return (
        <LoadError
          onRetry={() => {
            for (const query of queries) {
              void query.refetch();
            }
          }}
          retrying={queries.some((query) => query.isFetching)}
        />
      );
    }
    return (
      <Tabs
        value={tab}
        onValueChange={(value: CommitmentTab) => setTab(value)}
        className="flex-1 gap-4 md:gap-6"
      >
        <CommittedTotal month={month} groups={counted && groups} />
        <TabsList className="max-md:w-full">
          <PageTab value="all" label="Todos" count={counted && monthRows.length} />
          {groups.map(({ key, rows }) => (
            <PageTab
              key={key}
              value={key}
              // The whole names do not fit beside each other on a phone.
              label={isMobile ? sections[key].shortGroup : sections[key].group}
              count={counted && rows.length}
            />
          ))}
        </TabsList>
        <TabsContent value={tab} className="flex flex-col">
          <ListFrame
            view={view}
            searchLabel="Buscar no nome"
            notFoundTitle="Nenhum compromisso encontrado"
            noun={[noun[0], noun[1]]}
            placeholder={placeholder()}
          >
            <div
              aria-busy={updating}
              className={cn("flex flex-col gap-3 transition-opacity", updating && "opacity-50")}
            >
              {view.searching && (
                <p className="text-sm text-muted-foreground">
                  A busca achou {plural(view.total, noun[0], noun[1])}, somando{" "}
                  <span className="font-medium text-foreground tabular-nums">
                    {money.format(sumOf(view.found) / 100)}
                  </span>
                  .
                </p>
              )}
              <CommitmentList view={view} onOpen={edit} />
            </div>
          </ListFrame>
        </TabsContent>
      </Tabs>
    );
  }

  const monthPicker = (className?: string) => (
    <MonthNavigator
      month={month}
      onChange={setMonth}
      firstMonth={importStart.data?.month}
      {...(className && { className })}
    />
  );

  return (
    <Page
      title="Compromissos"
      actions={
        <>
          {!isMobile && monthPicker()}
          <NewCommitmentButton iconOnly={isMobile} onClick={add} />
        </>
      }
    >
      {isMobile && monthPicker("w-full")}
      {body()}
      {/* Outside of the list, so that adding the first one, or the last one leaving, does not remount them. */}
      <CommitmentPanel
        opened={panel?.opened}
        month={month}
        open={!!panel?.open}
        onClose={() => setPanel((current) => current && { ...current, open: false })}
        onSaved={(kind) => {
          if (tab === "installments") {
            setTab(kind);
          }
        }}
      />
      {accounts.data && categories.data && (
        <TransactionPanel
          opened={editing?.opened}
          overview={accounts.data}
          categories={categories.data}
          open={!!editing?.open}
          onClose={() => setEditing((current) => current && { ...current, open: false })}
        />
      )}
    </Page>
  );
}

function PageTab({
  value,
  label,
  count,
}: {
  value: CommitmentTab;
  label: string;
  count?: number | undefined;
}) {
  return (
    // Below `lg`, the four of them only fit with less room around each, and the count without its badge.
    <TabsTrigger value={value} className="max-lg:gap-1 max-lg:px-2 max-md:px-1">
      {label}{" "}
      {count !== undefined && (
        <Badge
          variant="secondary"
          className="max-lg:bg-transparent max-lg:px-0 max-lg:text-muted-foreground"
        >
          {count}
        </Badge>
      )}
    </TabsTrigger>
  );
}
