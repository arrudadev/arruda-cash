import { Skeleton } from "@/global/components/ui/skeleton";
import { formatMonthName } from "@/global/lib/dates";
import { money } from "@/global/lib/money";
import { type Commitment, describeSums, groupByKind, sumOf } from "../lib/commitments";

interface CommittedTotalProps {
  month: string;
  /** Everything that counts in the month, whatever the tab, or `undefined` while it loads. */
  items: Commitment[] | undefined;
}

export function CommittedTotal({ month, items }: CommittedTotalProps) {
  const title = `Comprometido em ${formatMonthName(month)}`;

  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <p className="text-sm text-muted-foreground">{title}</p>
      {items ? (
        <>
          <p className="text-4xl font-semibold tracking-tight tabular-nums md:text-5xl">
            {money.format(sumOf(items) / 100)}
          </p>
          <p className="text-sm text-muted-foreground">{describeSums(groupByKind(items))}</p>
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
