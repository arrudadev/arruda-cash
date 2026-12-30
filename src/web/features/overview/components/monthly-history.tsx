import { cn } from "cn";
import { Link } from "react-router";
import { formatSpent } from "@/features/transactions/lib/transactions";
import { Card } from "@/global/components/ui/card";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { formatMonth, shortMonthName } from "@/global/lib/dates";
import {
  capitalize,
  formatBarValue,
  historyBars,
  type MonthSpent,
  type OverviewType,
  overviewPath,
} from "../lib/overview";

interface MonthlyHistoryProps {
  /** The open one. */
  month: string;
  months: MonthSpent[];
  type: OverviewType | undefined;
}

export function MonthlyHistory({ month, months, type }: MonthlyHistoryProps) {
  const isMobile = useIsMobile();

  return (
    <section aria-label="Mês a mês">
      <Card className="@container px-4">
        <h2 className="font-heading text-base font-medium">Mês a mês</h2>
        <ul className="flex gap-1 @xl:gap-2">
          {historyBars(months).map((bar) => {
            const open = bar.month === month;
            return (
              <li key={bar.month} className="min-w-0 flex-1">
                <Link
                  to={overviewPath(bar.month, type)}
                  aria-label={`${capitalize(formatMonth(bar.month))}: ${formatSpent(bar.spentCents)}`}
                  aria-current={open ? "true" : undefined}
                  className="flex flex-col items-center gap-2 rounded-md py-1 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {/* The room above the tallest bar is for its value. */}
                  <span className="relative flex h-44 w-full flex-col items-center justify-end pt-6">
                    {/* A narrow column is thinner than its value, which would run into a taller neighbor. */}
                    {isMobile && open && (
                      <span className="absolute top-0 left-1/2 -translate-x-1/2 text-xs tabular-nums">
                        {formatBarValue(bar.spentCents)}
                      </span>
                    )}
                    <span
                      className={cn(
                        "relative w-full max-w-9 rounded-t-sm",
                        bar.height > 0 && "min-h-0.5",
                        open ? "bg-foreground" : "bg-muted-foreground",
                      )}
                      style={{ height: `${bar.height}%` }}
                    >
                      {!isMobile && (
                        <span
                          className={cn(
                            // Smaller when narrow, where twelve values of five digits would run into each other.
                            "absolute bottom-full left-1/2 -translate-x-1/2 pb-1 text-[0.625rem] whitespace-nowrap tabular-nums @xl:text-xs",
                            !open && "text-muted-foreground",
                          )}
                        >
                          {formatBarValue(bar.spentCents)}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className={cn("text-xs", open ? "font-medium" : "text-muted-foreground")}>
                    {capitalize(shortMonthName(bar.month))}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
