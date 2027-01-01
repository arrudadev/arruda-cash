import { cn } from "cn";
import { CircleAlert } from "lucide-react";
import { useState } from "react";
import { AccountIcon } from "@/features/accounts/components/account-icon";
import { ColorDot } from "@/features/categories/components/color-dot";
import { colors } from "@/features/categories/lib/categories";
import { BreakdownRow, columns } from "@/features/overview/components/breakdown-row";
import { SectionCard } from "@/features/overview/components/section-card";
import { categoriesAtFirst, withShares } from "@/features/overview/lib/overview";
import { Button } from "@/global/components/ui/button";
import {
  categoryColor,
  describeBlock,
  describeEmpty,
  formatReais,
  shortNameOfPeriod,
  toCents,
} from "../lib/view";
import type { BreakdownBlock, BreakdownGroup } from "../lib/view-data";
import { EmptyBlock } from "./empty-block";

export function BreakdownView({ block }: { block: BreakdownBlock }) {
  const { title, by, period, filters, totalBRL, previous, groups, others } = block;
  const [showsAll, setShowsAll] = useState(false);
  const description = describeBlock(period, filters, [`total de ${formatReais(totalBRL)}`]);

  if (!groups.length) {
    return (
      <EmptyBlock
        title={title}
        description={description}
        message={describeEmpty(period) ?? "Nada gasto nesse período."}
      />
    );
  }
  const rows = withShares(
    [
      ...groups,
      ...(others
        ? [{ ...others, id: "others", name: `Outras (${others.groupCount})`, color: undefined }]
        : []),
    ].map((group) => ({ ...group, spentCents: toCents(group.totalBRL) })),
  );
  const compared = previous && shortNameOfPeriod(previous.period);

  return (
    <SectionCard
      title={title}
      description={description}
      action={
        rows.length > categoriesAtFirst && (
          <Button variant="ghost" onClick={() => setShowsAll(!showsAll)}>
            {showsAll ? "Mostrar menos" : `Ver todas (${rows.length})`}
          </Button>
        )
      }
    >
      {compared && (
        <div
          aria-hidden
          className={cn(columns.compared, "hidden border-t py-2 text-muted-foreground @xl:grid")}
        >
          <span className="col-start-4 text-right">{shortNameOfPeriod(period)}</span>
          <span className="text-right">{compared}</span>
        </div>
      )}
      <ul>
        {(showsAll ? rows : rows.slice(0, categoriesAtFirst)).map((row) => (
          <li key={row.id} className="border-t">
            <BreakdownRow
              icon={<Icon by={by} group={row} />}
              name={row.name}
              // The name of an account differs at its end, which cutting it would hide.
              nameClassName={cn(
                by === "account" && "whitespace-normal",
                row.id === "none" && "text-warning",
              )}
              spentCents={row.spentCents}
              share={row.share}
              width={row.width}
              barClassName={barOf(by, row)}
              previous={
                compared
                  ? { month: compared, spentCents: toCents(row.previousTotalBRL ?? 0) }
                  : undefined
              }
            />
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

type Row = Pick<BreakdownGroup, "id" | "color" | "accountType">;

function Icon({ by, group }: { by: BreakdownBlock["by"]; group: Row }) {
  if (group.id === "none") {
    return <CircleAlert aria-hidden className="size-4 text-warning" />;
  }
  if (by === "account") {
    return (
      group.id !== "others" && (
        <AccountIcon type={group.accountType} className="size-4 text-muted-foreground" />
      )
    );
  }
  const color = categoryColor(group.color);
  return color && <ColorDot color={color} />;
}

function barOf(by: BreakdownBlock["by"], { id, color }: Row) {
  if (id === "none") {
    return "bg-warning";
  }
  const own = by === "category" ? categoryColor(color) : undefined;
  return own ? colors[own].dot : "bg-muted-foreground";
}
