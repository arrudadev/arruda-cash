import { useCommittedMonths } from "@/features/commitments/hooks/use-committed-months";
import type { CommittedMonth } from "@/features/commitments/lib/commitments";
import { formatSpent } from "@/features/transactions/lib/transactions";
import { ChoiceField } from "@/global/components/choice-field";
import { LoadError } from "@/global/components/load-error";
import { Skeleton } from "@/global/components/ui/skeleton";
import { formatMonth } from "@/global/lib/dates";
import { money } from "@/global/lib/money";
import {
  capitalize,
  commitmentsPeriod,
  committedBars,
  committedCents,
  describeCommittedMonth,
  describeSpentMonth,
  filteredTitle,
  type HistoryView,
  historyBars,
  historyViews,
  type MonthSpent,
  type OverviewType,
  overviewPath,
  type Totals,
} from "../lib/overview";
import { type MonthBar, MonthBars } from "./month-bars";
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
    const pathOf = (value: string) => overviewPath(value, chosenType);
    if (!ofCommitments) {
      return <MonthBars month={month} bars={spentBars(months, month)} pathOf={pathOf} />;
    }
    if (shown) {
      return (
        <>
          <MonthBars month={month} bars={commitmentBars(shown, month)} pathOf={pathOf} />
          <Legend />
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

function spentBars(months: MonthSpent[], open: string): MonthBar[] {
  return historyBars(months, open).map(({ month, spentCents }) => ({
    month,
    label: `${capitalize(formatMonth(month))}: ${formatSpent(spentCents)}`,
    cents: spentCents,
    segments: [
      {
        key: "spent",
        cents: spentCents,
        className: month === open ? "bg-foreground" : "bg-muted-foreground",
      },
    ],
  }));
}

function commitmentBars(months: CommittedMonth[], open: string): MonthBar[] {
  return months.map((total) => {
    const { month, billsCents, installmentsCents } = total;
    const cents = committedCents(total);
    const split = `${money.format(installmentsCents / 100)} em parcelas e ${money.format(billsCents / 100)} em contas fixas e assinaturas`;
    return {
      month,
      label: `${capitalize(formatMonth(month))}: ${money.format(cents / 100)}, sendo ${split}`,
      cents,
      segments: [
        { key: "installments", cents: installmentsCents, className: "bg-chart-1" },
        {
          key: "bills",
          cents: billsCents,
          className: month === open ? "bg-foreground" : "bg-muted-foreground",
        },
      ],
    };
  });
}

function Legend() {
  return (
    <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="size-2.5 rounded-xs bg-chart-1" />
        Parcelas
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="size-2.5 rounded-xs bg-muted-foreground" />
        Contas fixas e assinaturas
      </li>
    </ul>
  );
}
