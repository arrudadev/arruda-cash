import { cn } from "cn";
import { CalendarCheck } from "lucide-react";
import { useState } from "react";
import { EmptyPage } from "@/global/components/empty-page";
import { LoadError } from "@/global/components/load-error";
import { MonthPicker } from "@/global/components/month-picker";
import { Page } from "@/global/components/page";
import { Badge } from "@/global/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/global/components/ui/tabs";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { formatMonthName } from "@/global/lib/dates";
import { CommitmentList } from "../components/commitment-list";
import { CommitmentPanel, type OpenedCommitment } from "../components/commitment-panel";
import { CommitmentsSkeleton } from "../components/commitments-skeleton";
import { CommittedTotal } from "../components/committed-total";
import { NewCommitmentButton } from "../components/new-commitment-button";
import { useCommitments } from "../hooks/use-commitments";
import { useMonthAndTab } from "../hooks/use-month-and-tab";
import { type Commitment, type CommitmentTab, groupRows, sections } from "../lib/commitments";

export function CommitmentsPage() {
  const isMobile = useIsMobile();
  const { month, tab, setMonth, setTab } = useMonthAndTab();
  const commitments = useCommitments(month);
  const [panel, setPanel] = useState<{ opened: OpenedCommitment; open: boolean }>();
  const { data } = commitments;
  const updating = commitments.isPlaceholderData;
  // What the header counts is not of the month being loaded.
  const counted = updating ? undefined : data;

  // The installments are not added by hand.
  const addedKind = tab === "all" || tab === "installments" ? "fixed_bill" : tab;
  const add = () => setPanel({ opened: { kind: addedKind }, open: true });
  const edit = (commitment: Commitment) =>
    setPanel({ opened: { commitment, kind: commitment.kind }, open: true });

  const groups = groupRows(data);
  const monthRows = groups.flatMap((group) => group.rows);
  const shown = groups.filter((group) => group.rows.length && (tab === "all" || tab === group.key));

  function list() {
    // An empty list of the month shown before says nothing about the one being loaded.
    if (!data || (updating && !shown.length)) {
      return <CommitmentsSkeleton />;
    }
    if (shown.length) {
      return <CommitmentList groups={shown} onOpen={edit} />;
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
    // The installments are of one month, so having none in the month shown before says nothing about this one.
    if (data && !updating && !data.hasAny && !data.installments.length) {
      return (
        <EmptyPage
          icon={CalendarCheck}
          title="Nenhum compromisso ainda"
          description="Cadastre contas fixas e assinaturas para saber quanto do mês já tem destino. As parcelas do cartão entram sozinhas."
        />
      );
    }
    if (!data && commitments.isError) {
      return <LoadError onRetry={() => commitments.refetch()} retrying={commitments.isFetching} />;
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
          <div
            aria-busy={updating}
            className={cn("flex flex-1 flex-col transition-opacity", updating && "opacity-50")}
          >
            {list()}
          </div>
        </TabsContent>
      </Tabs>
    );
  }

  const monthPicker = (className?: string) => (
    <MonthPicker month={month} onChange={setMonth} {...(className && { className })} />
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
      {/* Outside of the list, so that adding the first one does not remount the panel. */}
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
