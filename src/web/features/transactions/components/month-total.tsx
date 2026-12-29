import { Skeleton } from "@/global/components/ui/skeleton";
import { formatMonthName } from "@/global/lib/dates";
import { describeMonth, formatSpent, type MonthSummary } from "../lib/transactions";

interface MonthTotalProps {
  month: string;
  /** May still be of the month shown before, or missing while the first one loads. */
  summary: MonthSummary | undefined;
}

export function MonthTotal({ month, summary }: MonthTotalProps) {
  const title = `Gastos em ${formatMonthName(month)}`;

  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <p className="text-sm text-muted-foreground">{title}</p>
      {summary?.month === month ? (
        <>
          <p className="text-4xl font-semibold tracking-tight tabular-nums md:text-5xl">
            {formatSpent(summary.spentCents)}
          </p>
          <p className="text-sm text-muted-foreground">{describeMonth(summary)}</p>
        </>
      ) : (
        <>
          <Skeleton className="h-10 w-48 md:h-12" />
          <Skeleton className="my-1 h-3 w-64" />
        </>
      )}
    </section>
  );
}
