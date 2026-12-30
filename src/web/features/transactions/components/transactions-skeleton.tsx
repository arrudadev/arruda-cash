import { Skeleton } from "@/global/components/ui/skeleton";

const rows = ["first", "second", "third", "fourth", "fifth", "sixth"];

export function TransactionsSkeleton() {
  return (
    <div role="status" aria-label="Carregando" className="rounded-xl border bg-card">
      {rows.map((row) => (
        <div
          key={row}
          className="flex h-14 items-center justify-between gap-3 border-t px-4 first:border-t-0"
        >
          <Skeleton className="h-3 w-40 md:w-64" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  );
}
