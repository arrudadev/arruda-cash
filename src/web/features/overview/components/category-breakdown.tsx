import { cn } from "cn";
import { CircleAlert } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { ColorDot } from "@/features/categories/components/color-dot";
import { colors } from "@/features/categories/lib/categories";
import { formatSpent } from "@/features/transactions/lib/transactions";
import { Button } from "@/global/components/ui/button";
import { Card } from "@/global/components/ui/card";
import { addMonths } from "@/global/lib/dates";
import {
  type CategoryRow,
  categoriesAtFirst,
  describeShare,
  monthTitle,
  type OverviewType,
  transactionsPath,
} from "../lib/overview";

// The whole row needs room for the columns, which the width of the screen does not tell, because of the sidebar.
const columns =
  "@xl:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_3rem_7rem_7rem] grid items-center gap-x-3 px-4";

interface CategoryBreakdownProps {
  month: string;
  type: OverviewType | undefined;
  rows: CategoryRow[];
}

export function CategoryBreakdown({ month, type, rows }: CategoryBreakdownProps) {
  const [showsAll, setShowsAll] = useState(false);
  const previous = monthTitle(addMonths(month, -1));

  return (
    <section aria-label="Por categoria">
      <Card className="@container gap-0 py-0">
        <h2 className="px-4 py-3 font-heading text-base font-medium">Por categoria</h2>
        {/* Each row says which month its amounts are of to who does not see the columns. */}
        <div
          aria-hidden
          className={cn(columns, "hidden border-t py-2 text-muted-foreground @xl:grid")}
        >
          <span className="col-start-4 text-right">{monthTitle(month)}</span>
          <span className="text-right">{previous}</span>
        </div>
        <ul>
          {(showsAll ? rows : rows.slice(0, categoriesAtFirst)).map((row) => (
            <li key={row.categoryId ?? "none"} className="border-t">
              <Row month={month} type={type} previous={previous} row={row} />
            </li>
          ))}
        </ul>
        {rows.length > categoriesAtFirst && (
          <div className="border-t p-2">
            <Button variant="ghost" className="w-full" onClick={() => setShowsAll(!showsAll)}>
              {showsAll ? "Mostrar menos" : `Mostrar todas (${rows.length})`}
            </Button>
          </div>
        )}
      </Card>
    </section>
  );
}

interface RowProps {
  month: string;
  type: OverviewType | undefined;
  previous: string;
  row: CategoryRow;
}

function Row({ month, type, previous, row }: RowProps) {
  const { categoryId, category, name, share, width } = row;
  const uncategorized = categoryId === null;

  return (
    <Link
      to={transactionsPath({ month, type, category: categoryId ?? "none" })}
      className={cn(
        columns,
        "grid-cols-[minmax(0,1fr)_auto] gap-y-1.5 py-3 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
      )}
    >
      <span className="flex min-w-0 items-center gap-2 font-medium @xl:col-start-1 @xl:row-start-1">
        <span className="flex size-4 shrink-0 items-center justify-center">
          {uncategorized && <CircleAlert aria-hidden className="size-4 text-warning" />}
          {category && <ColorDot color={category.color} />}
        </span>
        <span className={cn("truncate", uncategorized && "text-warning")}>{name}</span>
      </span>
      <span className="text-right font-medium tabular-nums @xl:col-start-4 @xl:row-start-1">
        {formatSpent(row.spentCents)}
      </span>
      {/* The whole line when narrow, so that the bars of all rows have the same length. */}
      <span aria-hidden className="col-span-2 @xl:col-span-1 @xl:col-start-2 @xl:row-start-1">
        {share !== null && (
          <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
            <span
              className={cn(
                "block h-full rounded-full",
                width > 0 && "min-w-1",
                uncategorized ? "bg-warning" : category && colors[category.color].dot,
              )}
              style={{ width: `${width}%` }}
            />
          </span>
        )}
      </span>
      <span className="col-start-2 row-start-3 text-right text-muted-foreground tabular-nums @xl:col-start-3 @xl:row-start-1">
        {share !== null && describeShare(share)}
      </span>
      <span className="col-start-1 row-start-3 text-muted-foreground tabular-nums @xl:col-start-5 @xl:row-start-1 @xl:text-right">
        <span className="@xl:sr-only">Em {previous.toLowerCase()}: </span>
        {formatSpent(row.previousSpentCents)}
      </span>
    </Link>
  );
}
