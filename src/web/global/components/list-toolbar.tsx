import type { ComponentProps, ReactNode } from "react";
import { SearchField } from "@/global/components/search-field";
import { Skeleton } from "@/global/components/ui/skeleton";

interface ListToolbarProps
  extends Pick<ComponentProps<typeof SearchField>, "value" | "onChange" | "maxLength" | "ref"> {
  searchLabel: string;
  /** The filters from 768 px up, or one icon button below that. */
  children?: ReactNode;
}

export function ListToolbar({ searchLabel, children, ...field }: ListToolbarProps) {
  return (
    <search className="flex flex-wrap items-center gap-3">
      <SearchField {...field} aria-label={searchLabel} className="max-md:flex-1 md:w-56" />
      {children}
    </search>
  );
}

export function ListToolbarSkeleton() {
  return (
    <div className="flex gap-3">
      <Skeleton className="h-11 max-md:flex-1 md:h-9 md:w-56" />
      <Skeleton className="size-11 md:hidden" />
    </div>
  );
}
