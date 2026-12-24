import { Skeleton } from "@/global/components/ui/skeleton";

const cards = [["first", "second", "third"], ["first"]];

export function AccountsSkeleton() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-4 md:gap-6">
      {cards.map((rows) => (
        <div key={rows.length} className="rounded-xl border bg-card">
          <div className="flex flex-col gap-2.5 p-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-24" />
          </div>
          {rows.map((row) => (
            <div key={row} className="flex h-16 items-center gap-3 border-t px-4">
              <Skeleton className="size-9 rounded-lg" />
              <div className="flex flex-col gap-2.5">
                <Skeleton className="h-3 w-32" />
                <Skeleton className="h-3 w-44" />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
