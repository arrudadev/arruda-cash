import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import { SortableHead } from "@/global/components/sortable-head";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/global/components/ui/table";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import type { ListView } from "@/global/hooks/use-list-view";
import { money } from "@/global/lib/money";
import {
  type Commitment,
  type CommitmentRow,
  type CommitmentSortKey,
  describeDueDay,
  describeKindAndSchedule,
  describeSchedule,
  sections,
  sortColumns,
} from "../lib/commitments";

interface CommitmentListProps {
  view: Pick<ListView<CommitmentRow, CommitmentSortKey>, "shown" | "directionOf" | "toggleSort">;
  onOpen: (commitment: Commitment) => void;
}

export function CommitmentList({ view, onOpen }: CommitmentListProps) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <ul className="overflow-hidden rounded-xl border bg-card">
        {view.shown.map((row) => (
          <li
            key={row.id}
            className="relative flex min-h-16 items-center gap-3 border-t px-4 py-3 first:border-t-0"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <Name row={row} onOpen={onOpen} />
              <span className="text-muted-foreground">{describeKindAndSchedule(row)}</span>
            </div>
            <Amount cents={row.amountCents} />
          </li>
        ))}
      </ul>
    );
  }

  const head = (key: CommitmentSortKey, className?: string) => (
    <SortableHead
      direction={view.directionOf(key)}
      onSort={() => view.toggleSort(key)}
      {...(className && { className })}
    >
      {sortColumns[key].label}
    </SortableHead>
  );

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {head("name")}
            {/* Below `xl`, the columns take less room, so that the name keeps some. */}
            {head("kind", "w-24 px-2 xl:w-32 xl:px-4")}
            {head("dueDay", "w-20 px-2 max-lg:hidden xl:w-24 xl:px-4")}
            {head("end", "w-48 px-2 max-lg:hidden xl:w-64 xl:px-4")}
            {head("amount", "w-28 px-2 text-right xl:w-40 xl:px-4")}
            <TableHead className="w-10 px-0">
              <span className="sr-only">Abrir</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {view.shown.map((row) => (
            <TableRow
              key={row.id}
              className={cn("relative h-12", !row.commitment && "hover:bg-transparent")}
            >
              <TableCell className="px-4">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <Name row={row} onOpen={onOpen} />
                  {/* Between `md` and `lg` there is no room for the columns of the day and the end. */}
                  <span className="whitespace-normal text-muted-foreground lg:hidden">
                    {describeSchedule(row)}
                  </span>
                </div>
              </TableCell>
              <TableCell className="px-2 text-muted-foreground xl:px-4">
                {sections[row.kind].name}
              </TableCell>
              <TableCell className="px-2 text-muted-foreground max-lg:hidden xl:px-4">
                {describeDueDay(row.dueDay)}
              </TableCell>
              <TableCell className="truncate px-2 text-muted-foreground max-lg:hidden xl:px-4">
                {row.end}
              </TableCell>
              <TableCell className="px-2 text-right xl:px-4">
                <Amount cents={row.amountCents} />
              </TableCell>
              <TableCell className="px-0">
                {row.commitment && (
                  <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Name({
  row: { name, commitment },
  onOpen,
}: Pick<CommitmentListProps, "onOpen"> & { row: CommitmentRow }) {
  if (!commitment) {
    return <span className="truncate font-medium">{name}</span>;
  }
  return (
    // Its `after` covers the whole row.
    <button
      type="button"
      onClick={() => onOpen(commitment)}
      className="truncate text-left font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
    >
      {name}
    </button>
  );
}

function Amount({ cents }: { cents: number }) {
  return (
    <span className="font-medium whitespace-nowrap tabular-nums">{money.format(cents / 100)}</span>
  );
}
