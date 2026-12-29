import { cn } from "cn";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/global/components/ui/select";
import { firstDirection, otherDirection, type Sort, type SortOption } from "@/global/lib/sort";

interface SortSelectProps<Key extends string> {
  columns: Partial<Record<Key, SortOption>>;
  sort: Sort<Key> | undefined;
  onChange: (sort: Sort<Key> | undefined) => void;
  defaultLabel?: string;
  id?: string;
  className?: string;
}

export function SortSelect<Key extends string>({
  columns,
  sort,
  onChange,
  defaultLabel = "Ordem padrão",
  id,
  className,
}: SortSelectProps<Key>) {
  const defaultOrder = { value: "default", label: defaultLabel, sort: undefined };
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
      <SelectTrigger id={id} aria-label="Ordenar" className={cn("min-w-0", className)}>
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

function optionLabel({ label, numeric, labels }: SortOption, direction: Sort["direction"]) {
  if (labels) {
    return labels[direction];
  }
  if (numeric) {
    return `${direction === "desc" ? "Mais" : "Menos"} ${label.toLowerCase()}`;
  }
  return `${label}: ${direction === "asc" ? "A a Z" : "Z a A"}`;
}
