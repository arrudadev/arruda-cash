import { cn } from "cn";
import { CircleAlert } from "lucide-react";
import { useState } from "react";
import { ColorDot } from "@/features/categories/components/color-dot";
import { colors } from "@/features/categories/lib/categories";
import { Button } from "@/global/components/ui/button";
import { addMonths, formatMonthName } from "@/global/lib/dates";
import { type Breakdown, type CategoryRow, categoriesAtFirst, monthTitle } from "../lib/overview";
import { BreakdownRow, columns } from "./breakdown-row";
import { SectionCard } from "./section-card";

interface CategoryBreakdownProps {
  title: string;
  month: string;
  rows: CategoryRow[];
  compared: boolean;
  onOpen: (breakdown: Breakdown) => void;
}

export function CategoryBreakdown({
  title,
  month,
  rows,
  compared,
  onOpen,
}: CategoryBreakdownProps) {
  const [showsAll, setShowsAll] = useState(false);
  const previous = addMonths(month, -1);

  return (
    <SectionCard
      title={title}
      action={
        rows.length > categoriesAtFirst && (
          <Button variant="ghost" onClick={() => setShowsAll(!showsAll)}>
            {showsAll ? "Mostrar menos" : `Ver todas (${rows.length})`}
          </Button>
        )
      }
    >
      {/* Each row says which month its amounts are of to who does not see the columns. */}
      {compared && (
        <div
          aria-hidden
          className={cn(columns.compared, "hidden border-t py-2 text-muted-foreground @xl:grid")}
        >
          <span className="col-start-4 text-right">{monthTitle(month)}</span>
          <span className="text-right">{monthTitle(previous)}</span>
        </div>
      )}
      <ul>
        {(showsAll ? rows : rows.slice(0, categoriesAtFirst)).map((row) => {
          const uncategorized = row.categoryId === null;
          return (
            <li key={row.categoryId ?? "none"} className="border-t">
              <BreakdownRow
                icon={
                  <>
                    {uncategorized && <CircleAlert aria-hidden className="size-4 text-warning" />}
                    {row.category && <ColorDot color={row.category.color} />}
                  </>
                }
                name={row.name}
                nameClassName={uncategorized ? "text-warning" : undefined}
                spentCents={row.spentCents}
                share={row.share}
                width={row.width}
                barClassName={
                  uncategorized ? "bg-warning" : row.category && colors[row.category.color].dot
                }
                previous={
                  compared
                    ? { month: formatMonthName(previous), spentCents: row.previousSpentCents }
                    : undefined
                }
                onOpen={() => onOpen({ categoryId: row.categoryId })}
              />
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
