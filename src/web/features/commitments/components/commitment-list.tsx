import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/global/components/ui/table";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { money } from "@/global/lib/money";
import { plural } from "@/global/lib/plural";
import {
  type Commitment,
  type CommitmentGroup,
  type CommitmentRow,
  describeDueDay,
  describeSchedule,
  sections,
  sumOf,
} from "../lib/commitments";

interface CommitmentListProps {
  /** None of them empty. */
  groups: CommitmentGroup[];
  onOpen: (commitment: Commitment) => void;
}

export function CommitmentList({ groups, onOpen }: CommitmentListProps) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <div className="overflow-hidden rounded-xl border bg-card">
        {groups.map(({ key, rows }) => (
          <section
            key={key}
            aria-label={sections[key].heading}
            className="border-t first:border-t-0"
          >
            <div className="flex justify-between gap-3 bg-muted/50 px-4 py-2 font-medium text-muted-foreground">
              <h2>{sections[key].heading}</h2>
              <span className="whitespace-nowrap tabular-nums">
                {money.format(sumOf(rows) / 100)}
              </span>
            </div>
            <ul>
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="relative flex min-h-16 items-center gap-3 border-t px-4 py-3"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <Name row={row} onOpen={onOpen} />
                    <span className="text-muted-foreground">{describeSchedule(row)}</span>
                  </div>
                  <Amount cents={row.amountCents} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  const [first] = groups;
  const count = groups.reduce((sum, { rows }) => sum + rows.length, 0);
  const noun: readonly [string, string] =
    groups.length === 1 && first ? sections[first.key].noun : ["compromisso", "compromissos"];

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-4 text-muted-foreground">Nome</TableHead>
            {/* Hidden by width, not by display: the `colSpan` of a group would add columns in their place. */}
            <TableHead className="w-0 px-0 text-muted-foreground lg:w-24 lg:px-4">
              <span className="hidden lg:inline">Vence</span>
            </TableHead>
            <TableHead className="w-0 px-0 text-muted-foreground lg:w-64 lg:px-4">
              <span className="hidden lg:inline">Termina</span>
            </TableHead>
            <TableHead className="w-32 px-4 text-right text-muted-foreground xl:w-40">
              Valor
            </TableHead>
            <TableHead className="w-10 px-0">
              <span className="sr-only">Abrir</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        {groups.map(({ key, rows }) => (
          <TableBody key={key} className="border-t first-of-type:border-t-0">
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead scope="rowgroup" colSpan={3} className="px-4 text-muted-foreground">
                {sections[key].heading}
              </TableHead>
              <TableCell className="px-4 text-right font-medium text-muted-foreground tabular-nums">
                {money.format(sumOf(rows) / 100)}
              </TableCell>
              <TableCell className="px-0" />
            </TableRow>
            {rows.map((row) => (
              <TableRow
                key={row.id}
                className={cn("relative h-12", !row.commitment && "hover:bg-transparent")}
              >
                <TableCell className="px-4">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <Name row={row} onOpen={onOpen} />
                    {/* Between `md` and `lg` there is no room for the columns of the day and the end. */}
                    <span className="text-muted-foreground lg:hidden">{describeSchedule(row)}</span>
                  </div>
                </TableCell>
                <TableCell className="px-0 text-muted-foreground lg:px-4">
                  <span className="hidden lg:inline">{describeDueDay(row.dueDay)}</span>
                </TableCell>
                <TableCell className="px-0 text-muted-foreground lg:px-4">
                  <span className="hidden truncate lg:block">{row.end}</span>
                </TableCell>
                <TableCell className="px-4 text-right">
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
        ))}
      </Table>
      <p className="border-t px-4 py-3 text-muted-foreground">{plural(count, ...noun)}</p>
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
