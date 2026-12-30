import { cn } from "cn";
import { Skeleton } from "@/global/components/ui/skeleton";

const cards = ["spent", "everyday", "committed"];
const rows = ["first", "second", "third", "fourth"];
const bars = ["h-20", "h-24", "h-28", "h-16", "h-24", "h-32", "h-20", "h-28", "h-24", "h-32"];

export function OverviewSkeleton() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-4 md:gap-6">
      <div className="@container">
        <div className="grid gap-4 lg:gap-6 @lg:grid-cols-2 @3xl:grid-cols-3">
          {cards.map((card) => (
            <div
              key={card}
              className="flex flex-col gap-2 rounded-xl border bg-card p-4 md:px-3 lg:px-6 @lg:first:col-span-2 @3xl:first:col-span-1"
            >
              <Skeleton className="h-3 w-32 max-w-full" />
              <Skeleton className="h-10 w-40 max-w-full" />
              <Skeleton className="h-3 w-48 max-w-full" />
            </div>
          ))}
        </div>
      </div>
      <Rows />
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-4">
        <Skeleton className="h-3 w-24" />
        <div className="flex h-40 items-end gap-2 md:gap-4">
          {bars.map((height, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: The blocks never change.
            <Skeleton key={index} className={cn("flex-1", height)} />
          ))}
        </div>
      </div>
      <div className="@container">
        <div className="grid grid-cols-1 gap-4 lg:gap-6 @2xl:grid-cols-2">
          <Rows />
          <Rows />
        </div>
      </div>
    </div>
  );
}

function Rows() {
  return (
    <div className="rounded-xl border bg-card">
      <div className="p-4">
        <Skeleton className="h-3 w-28" />
      </div>
      {rows.map((row) => (
        <div key={row} className="flex h-14 items-center justify-between gap-3 border-t px-4">
          <Skeleton className="h-3 w-40 max-w-1/2" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  );
}
