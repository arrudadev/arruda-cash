import { Skeleton } from "@/global/components/ui/skeleton";

const days = [["first", "second", "third"], ["first", "second"], ["first"]];

export function TransactionsSkeleton() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-4">
      {days.map((rows) => (
        <div key={rows.length} className="rounded-xl border bg-card">
          <div className="p-4">
            <Skeleton className="h-3 w-36" />
          </div>
          {rows.map((row) => (
            <div key={row} className="flex h-14 items-center justify-between gap-3 border-t px-4">
              <Skeleton className="h-3 w-40 md:w-64" />
              <Skeleton className="h-3 w-20" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
