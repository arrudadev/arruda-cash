import { cn } from "cn";
import type { ReactNode } from "react";
import { formatSpent } from "@/features/transactions/lib/transactions";
import { describeShare, type Share } from "../lib/overview";

// The whole row needs room for the columns, which the width of the screen does not tell, because of the sidebar.
export const columns = {
  compared:
    "@xl:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_3rem_7rem_7rem] grid items-center gap-x-3 px-4",
  alone: "@xl:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_3rem_7rem] grid items-center gap-x-3 px-4",
};

interface BreakdownRowProps extends Share {
  icon: ReactNode;
  name: string;
  nameClassName?: string | undefined;
  spentCents: number;
  barClassName: string | undefined;
  previous?: { month: string; spentCents: number } | undefined;
  onOpen?: (() => void) | undefined;
}

export function BreakdownRow({
  icon,
  name,
  nameClassName,
  spentCents,
  share,
  width,
  barClassName,
  previous,
  onOpen,
}: BreakdownRowProps) {
  const className = cn(
    previous
      ? [columns.compared, "grid-cols-[minmax(0,1fr)_auto]"]
      : [columns.alone, "grid-cols-[minmax(0,1fr)_auto_auto]"],
    "w-full gap-y-1.5 py-3 text-left",
  );
  const content = (
    <>
      <span className="flex min-w-0 items-center gap-2 font-medium @xl:col-start-1 @xl:row-start-1">
        <span className="flex size-4 shrink-0 items-center justify-center">{icon}</span>
        <span className={cn("truncate", nameClassName)}>{name}</span>
      </span>
      <span
        className={cn(
          "text-right font-medium tabular-nums @xl:col-start-4 @xl:row-start-1",
          !previous && "col-start-3 row-start-1",
        )}
      >
        {formatSpent(spentCents)}
      </span>
      {/* The whole line when narrow, so that the bars of all rows have the same length. */}
      <span
        aria-hidden
        className={cn(
          "@xl:col-span-1 @xl:col-start-2 @xl:row-start-1",
          previous ? "col-span-2" : "col-span-3",
        )}
      >
        {share !== null && (
          <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
            <span
              className={cn("block h-full rounded-full", width > 0 && "min-w-1", barClassName)}
              style={{ width: `${width}%` }}
            />
          </span>
        )}
      </span>
      <span
        className={cn(
          "col-start-2 text-right text-muted-foreground tabular-nums @xl:col-start-3 @xl:row-start-1",
          previous ? "row-start-3" : "row-start-1",
        )}
      >
        {share !== null && describeShare(share)}
      </span>
      {previous && (
        <span className="col-start-1 row-start-3 text-muted-foreground tabular-nums @xl:col-start-5 @xl:row-start-1 @xl:text-right">
          <span className="@xl:sr-only">Em {previous.month}: </span>
          {formatSpent(previous.spentCents)}
        </span>
      )}
    </>
  );

  if (!onOpen) {
    return <div className={className}>{content}</div>;
  }
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onOpen}
      className={cn(
        className,
        "cursor-pointer outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
      )}
    >
      {content}
    </button>
  );
}
