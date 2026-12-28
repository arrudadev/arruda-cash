import type { ComponentProps } from "react";
import { ColorDot } from "@/features/categories/components/color-dot";
import type { Category } from "@/features/categories/lib/categories";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/global/components/ui/select";

const all = "all";
const allLabel = "Todas as categorias";
const none = "none";
const noneLabel = "Sem categoria";

interface CategorySelectProps
  extends Pick<ComponentProps<typeof SelectTrigger>, "id" | "className" | "aria-label"> {
  categories: Category[];
  category: string | undefined;
  onChange: (category: string | undefined) => void;
}

export function CategorySelect({
  categories,
  category,
  onChange,
  ...trigger
}: CategorySelectProps) {
  const selected = categories.find(({ id }) => id === category);

  return (
    <Select
      value={category ?? all}
      onValueChange={(value) => onChange(value === all || !value ? undefined : value)}
    >
      <SelectTrigger {...trigger}>
        <SelectValue>{category === none ? noneLabel : (selected?.name ?? allLabel)}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectItem value={all}>{allLabel}</SelectItem>
        <SelectItem value={none}>{noneLabel}</SelectItem>
        {categories.map((item) => (
          <SelectItem key={item.id} value={item.id}>
            <ColorDot color={item.color} />
            {item.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
