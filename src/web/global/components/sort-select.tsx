import { cn } from "cn";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/global/components/ui/select";
import { firstDirection, otherDirection, type Sort, type SortOption } from "@/global/lib/sort";

const defaultOrder = { value: "default", label: "Ordem padrão", sort: undefined };

interface SortSelectProps<Key extends string> {
  columns: Record<Key, SortOption>;
  sort: Sort<Key> | undefined;
  onChange: (sort: Sort<Key> | undefined) => void;
  className?: string;
}

/** The same sorting as the headers of a table, for where there are none. */
export function SortSelect<Key extends string>({
  columns,
  sort,
  onChange,
  className,
}: SortSelectProps<Key>) {
  const options = (Object.entries(columns) as [Key, SortOption][]).flatMap(([key, column]) => {
    const first = firstDirection(column);
    return [first, otherDirection(first)].map((direction) => ({
      value: `${key}:${direction}`,
      label: optionLabel(column, direction),
      sort: { key, direction },
    }));
  });
  const all = [defaultOrder, ...options];
  const selected =
    options.find((option) => option.value === `${sort?.key}:${sort?.direction}`) ?? defaultOrder;

  return (
    <Select
      value={selected.value}
      onValueChange={(value) => onChange(all.find((option) => option.value === value)?.sort)}
    >
      <SelectTrigger aria-label="Ordenar" className={cn("min-w-0", className)}>
        <SelectValue>{selected.label}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end" className="min-w-52">
        {all.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function optionLabel({ label, numeric }: SortOption, direction: Sort["direction"]) {
  if (numeric) {
    return `${direction === "desc" ? "Mais" : "Menos"} ${label.toLowerCase()}`;
  }
  return `${label}: ${direction === "asc" ? "A a Z" : "Z a A"}`;
}
