import { ListToolbarSkeleton } from "@/global/components/list-toolbar";
import { Skeleton } from "@/global/components/ui/skeleton";

const rows = ["first", "second", "third", "fourth"];

export function CategoriesSkeleton() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-4 md:gap-6">
      <ListToolbarSkeleton />
      <div className="rounded-xl border bg-card">
        {rows.map((row) => (
          <div key={row} className="flex h-13 items-center gap-3 border-t px-4 first:border-t-0">
            <Skeleton className="size-2 rounded-full" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>
    </div>
  );
}
