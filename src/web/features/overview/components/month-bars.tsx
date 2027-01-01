import { cn } from "cn";
import type { ReactNode } from "react";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { shortMonthName } from "@/global/lib/dates";
import { barHeights, capitalize, formatBarValue } from "../lib/overview";

export interface MonthBar {
  month: string;
  label: string;
  cents: number;
  segments: { key: string; cents: number; className: string }[];
}

export interface BarControl {
  "aria-label": string;
  "aria-current": "true" | undefined;
  className: string;
  children: ReactNode;
}

interface MonthBarsProps {
  month: string;
  bars: MonthBar[];
  /** What is clicked in each bar, which in the app is a link to its month. */
  control: (month: string, props: BarControl) => ReactNode;
  /** Whether only the value of the open month is written. Default: on mobile. */
  compact?: boolean | undefined;
}

export function MonthBars({ month, bars, control, compact }: MonthBarsProps) {
  const isMobile = useIsMobile();
  const writesOnlyOpen = compact ?? isMobile;
  const heights = barHeights(bars.map(({ cents }) => cents));

  return (
    <ul className="flex gap-1 @xl:gap-2">
      {bars.map((bar, index) => {
        const open = bar.month === month;
        const height = heights[index] ?? 0;
        return (
          <li key={bar.month} className="min-w-0 flex-1">
            {control(bar.month, {
              "aria-label": bar.label,
              "aria-current": open ? "true" : undefined,
              className:
                "flex w-full flex-col items-center gap-2 rounded-md py-1 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
              children: (
                <>
                  {/* The room above the tallest bar is for its value. */}
                  <span className="relative flex h-44 w-full flex-col items-center justify-end pt-6">
                    {/* A narrow column is thinner than its value, which would run into a taller neighbor. */}
                    {writesOnlyOpen && open && (
                      <span className="absolute top-0 left-1/2 -translate-x-1/2 text-xs tabular-nums">
                        {formatBarValue(bar.cents)}
                      </span>
                    )}
                    <span
                      className={cn("relative w-full max-w-9", height > 0 && "min-h-0.5")}
                      style={{ height: `${height}%` }}
                    >
                      <span className="flex size-full flex-col overflow-hidden rounded-t-sm">
                        {bar.segments.map((segment) => (
                          <span
                            key={segment.key}
                            className={cn("basis-0", segment.className)}
                            style={{ flexGrow: Math.max(segment.cents, 0) }}
                          />
                        ))}
                      </span>
                      {!writesOnlyOpen && (
                        <span
                          className={cn(
                            // Smaller when narrow, where twelve values of five digits would run into each other.
                            "absolute bottom-full left-1/2 -translate-x-1/2 pb-1 text-[0.625rem] whitespace-nowrap tabular-nums @xl:text-xs",
                            !open && "text-muted-foreground",
                          )}
                        >
                          {formatBarValue(bar.cents)}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className={cn("text-xs", open ? "font-medium" : "text-muted-foreground")}>
                    {capitalize(shortMonthName(bar.month))}
                  </span>
                </>
              ),
            })}
          </li>
        );
      })}
    </ul>
  );
}
