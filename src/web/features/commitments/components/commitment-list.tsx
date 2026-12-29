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
  describeDueDay,
  describeEndIn,
  describeSchedule,
  kinds,
  sumOf,
} from "../lib/commitments";

interface CommitmentListProps {
  /** None of them empty. */
  groups: CommitmentGroup[];
  month: string;
  onOpen: (commitment: Commitment) => void;
}

export function CommitmentList({ groups, month, onOpen }: CommitmentListProps) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <div className="overflow-hidden rounded-xl border bg-card">
        {groups.map(({ kind, items }) => (
          <section key={kind} aria-label={kinds[kind].group} className="border-t first:border-t-0">
            <div className="flex justify-between gap-3 bg-muted/50 px-4 py-2 font-medium text-muted-foreground">
              <h2>{kinds[kind].group}</h2>
              <span className="tabular-nums">{money.format(sumOf(items) / 100)}</span>
            </div>
            <ul>
              {items.map((commitment) => (
                <li
                  key={commitment.id}
                  className="relative flex min-h-16 items-center gap-3 border-t px-4 py-3"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <OpenButton commitment={commitment} onOpen={onOpen} />
                    <span className="truncate text-muted-foreground">
                      {describeSchedule(commitment, month)}
                    </span>
                  </div>
                  <Amount commitment={commitment} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  const [first] = groups;
  const count = groups.reduce((sum, { items }) => sum + items.length, 0);
  const noun: readonly [string, string] =
    groups.length === 1 && first ? kinds[first.kind].noun : ["compromisso", "compromissos"];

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
            <TableHead className="w-0 px-0 text-muted-foreground lg:w-48 lg:px-4">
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
        {groups.map(({ kind, items }) => (
          <TableBody key={kind} className="border-t first-of-type:border-t-0">
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead scope="rowgroup" colSpan={3} className="px-4 text-muted-foreground">
                {kinds[kind].group}
              </TableHead>
              <TableCell className="px-4 text-right font-medium text-muted-foreground tabular-nums">
                {money.format(sumOf(items) / 100)}
              </TableCell>
              <TableCell className="px-0" />
            </TableRow>
            {items.map((commitment) => (
              <TableRow key={commitment.id} className="relative h-12">
                <TableCell className="px-4">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <OpenButton commitment={commitment} onOpen={onOpen} />
                    {/* Between `md` and `lg` there is no room for the columns of the day and the end. */}
                    <span className="truncate text-muted-foreground lg:hidden">
                      {describeSchedule(commitment, month)}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="px-0 text-muted-foreground lg:px-4">
                  <span className="hidden lg:inline">{describeDueDay(commitment.dueDay)}</span>
                </TableCell>
                <TableCell className="px-0 text-muted-foreground lg:px-4">
                  <span className="hidden truncate lg:block">
                    {describeEndIn(commitment.endMonth, month)}
                  </span>
                </TableCell>
                <TableCell className="px-4 text-right">
                  <Amount commitment={commitment} />
                </TableCell>
                <TableCell className="px-0">
                  <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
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

function OpenButton({
  commitment,
  onOpen,
}: Pick<CommitmentListProps, "onOpen"> & { commitment: Commitment }) {
  return (
    // Its `after` covers the whole row.
    <button
      type="button"
      onClick={() => onOpen(commitment)}
      className="truncate text-left font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
    >
      {commitment.name}
    </button>
  );
}

function Amount({ commitment }: { commitment: Commitment }) {
  return (
    <span className="font-medium whitespace-nowrap tabular-nums">
      {money.format(commitment.amountCents / 100)}
    </span>
  );
}
