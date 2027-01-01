import { Link } from "react-router";
import { useCommittedMonths } from "@/features/commitments/hooks/use-committed-months";
import type { CommittedMonth } from "@/features/commitments/lib/commitments";
import { ChoiceField } from "@/global/components/choice-field";
import { LoadError } from "@/global/components/load-error";
import { Skeleton } from "@/global/components/ui/skeleton";
import {
  commitmentsPeriod,
  committedBars,
  describeCommittedMonth,
  describeSpentMonth,
  filteredTitle,
  type HistoryView,
  historyViews,
  type MonthSpent,
  type OverviewType,
  overviewPath,
  type Totals,
} from "../lib/overview";
import { CommitmentLegend, commitmentBars, spentBars } from "./history-bars";
import { type BarControl, MonthBars } from "./month-bars";
import { SectionCard } from "./section-card";

const options = Object.entries(historyViews).map(([value, label]) => ({
  value: value as HistoryView,
  label,
}));

interface MonthlyHistoryProps {
  view: HistoryView;
  onViewChange: (view: HistoryView) => void;
  /** The open one. */
  month: string;
  months: MonthSpent[];
  totals: Totals;
  /** The one of what is shown, and the one of the links, which may still be loading. */
  type: OverviewType | undefined;
  chosenType: OverviewType | undefined;
  importStart: string | null;
  committed: CommittedMonth | undefined;
}

export function MonthlyHistory({
  view,
  onViewChange,
  month,
  months,
  totals,
  type,
  chosenType,
  importStart,
  committed,
}: MonthlyHistoryProps) {
  const commitments = useCommittedMonths(commitmentsPeriod(month, importStart), {
    paused: view !== "commitments",
  });
  const ofCommitments = view === "commitments";
  const loaded = commitments.data;
  const shown =
    loaded &&
    committedBars(
      loaded.months,
      loaded.first,
      commitments.isPlaceholderData ? undefined : committed,
    );
  const open = shown?.find((total) => total.month === month);

  function description() {
    if (!ofCommitments) {
      return describeSpentMonth({ month, ...totals });
    }
    if (!loaded) {
      return undefined;
    }
    // Keeps the line, so that the header does not jump while the open month loads.
    return open ? describeCommittedMonth(loaded.months, open) : "Carregando…";
  }

  function chart() {
    const link = (value: string, props: BarControl) => (
      <Link to={overviewPath(value, chosenType)} {...props} />
    );
    if (!ofCommitments) {
      return <MonthBars month={month} bars={spentBars(months, month)} control={link} />;
    }
    if (shown) {
      return (
        <>
          <MonthBars month={month} bars={commitmentBars(shown, month)} control={link} />
          <CommitmentLegend />
        </>
      );
    }
    return commitments.isError ? (
      <LoadError onRetry={() => void commitments.refetch()} retrying={commitments.isFetching} />
    ) : (
      <div role="status" aria-label="Carregando">
        <Skeleton className="h-52" />
      </div>
    );
  }

  return (
    <SectionCard
      title={ofCommitments ? "Mês a mês" : filteredTitle("Mês a mês", type)}
      description={description()}
      busy={ofCommitments && commitments.isPlaceholderData}
      action={
        <ChoiceField
          hideLabel
          label="O que mostrar no gráfico"
          className="w-56"
          value={view}
          options={options}
          onChange={onViewChange}
        />
      }
    >
      <div className="flex flex-col gap-3 px-4 pb-4">{chart()}</div>
    </SectionCard>
  );
}
