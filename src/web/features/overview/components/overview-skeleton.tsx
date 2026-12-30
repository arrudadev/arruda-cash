import { Skeleton } from "@/global/components/ui/skeleton";

const cards = ["spent", "committed"];
const rows = ["first", "second", "third", "fourth"];

export function OverviewSkeleton() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-4 md:gap-6">
      <div className="grid gap-4 md:grid-cols-2 lg:gap-6">
        {cards.map((card) => (
          <div
            key={card}
            className="flex flex-col gap-2 rounded-xl border bg-card p-4 md:px-3 lg:px-6"
          >
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-10 w-40" />
            <Skeleton className="h-3 w-48" />
          </div>
        ))}
      </div>
      <div className="rounded-xl border bg-card">
        <div className="p-4">
          <Skeleton className="h-3 w-28" />
        </div>
        {rows.map((row) => (
          <div key={row} className="flex h-14 items-center justify-between gap-3 border-t px-4">
            <Skeleton className="h-3 w-40 md:w-64" />
            <Skeleton className="h-3 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
