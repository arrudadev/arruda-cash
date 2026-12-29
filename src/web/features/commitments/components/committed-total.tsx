import { Skeleton } from "@/global/components/ui/skeleton";
import { formatMonthName } from "@/global/lib/dates";
import { money } from "@/global/lib/money";
import { type CommitmentGroup, describeSums, sumOf } from "../lib/commitments";

interface CommittedTotalProps {
  month: string;
  groups: CommitmentGroup[] | undefined;
}

export function CommittedTotal({ month, groups }: CommittedTotalProps) {
  const title = `Comprometido em ${formatMonthName(month)}`;

  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <p className="text-sm text-muted-foreground">{title}</p>
      {groups ? (
        <>
          <p className="text-4xl font-semibold tracking-tight tabular-nums md:text-5xl">
            {money.format(sumOf(groups.flatMap(({ rows }) => rows)) / 100)}
          </p>
          <p className="text-sm text-muted-foreground">{describeSums(groups)}</p>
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
