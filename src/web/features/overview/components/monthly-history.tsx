import { formatSpent } from "@/features/transactions/lib/transactions";
import { formatMonth } from "@/global/lib/dates";
import {
  capitalize,
  describeSpentMonth,
  historyBars,
  type MonthSpent,
  type OverviewType,
  overviewPath,
  type Totals,
} from "../lib/overview";
import { MonthBars } from "./month-bars";
import { SectionCard } from "./section-card";

interface MonthlyHistoryProps {
  title: string;
  /** The open one. */
  month: string;
  months: MonthSpent[];
  totals: Totals;
  /** The one of the links, which may still be loading. */
  type: OverviewType | undefined;
}

export function MonthlyHistory({ title, month, months, totals, type }: MonthlyHistoryProps) {
  const bars = historyBars(months, month).map((total) => {
    const open = total.month === month;
    return {
      month: total.month,
      label: `${capitalize(formatMonth(total.month))}: ${formatSpent(total.spentCents)}`,
      cents: total.spentCents,
      segments: [
        {
          key: "spent",
          cents: total.spentCents,
          className: open ? "bg-foreground" : "bg-muted-foreground",
        },
      ],
    };
  });

  return (
    <SectionCard title={title} description={describeSpentMonth({ month, ...totals })}>
      <div className="px-4 pb-4">
        <MonthBars month={month} bars={bars} pathOf={(value) => overviewPath(value, type)} />
      </div>
    </SectionCard>
  );
}
