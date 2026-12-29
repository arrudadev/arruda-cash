import { cn } from "cn";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import type { ComponentProps } from "react";
import { TableHead } from "@/global/components/ui/table";
import type { Sort } from "@/global/lib/sort";

interface SortableHeadProps extends ComponentProps<typeof TableHead> {
  /** `undefined` when the table is not sorted by this column. */
  direction: Sort["direction"] | undefined;
  onSort: () => void;
}

const states = {
  asc: { ariaSort: "ascending", Icon: ArrowUp },
  desc: { ariaSort: "descending", Icon: ArrowDown },
} as const;

export function SortableHead({
  direction,
  onSort,
  className,
  children,
  ...props
}: SortableHeadProps) {
  const state = direction && states[direction];
  const Icon = state?.Icon ?? ChevronsUpDown;

  return (
    <TableHead
      aria-sort={state?.ariaSort}
      className={cn("px-4 text-muted-foreground", className)}
      {...props}
    >
      <button
        type="button"
        onClick={onSort}
        className={cn(
          "inline-flex max-w-full items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
          state && "text-foreground",
        )}
      >
        <span className="truncate">{children}</span>
        <Icon aria-hidden className={cn("size-3.5 shrink-0", !state && "opacity-50")} />
      </button>
    </TableHead>
  );
}
