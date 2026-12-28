import { useId } from "react";
import { ColorDot } from "@/features/categories/components/color-dot";
import type { Category } from "@/features/categories/lib/categories";
import { Field, FieldDescription, FieldLabel } from "@/global/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/global/components/ui/select";

const none = "none";
const noneLabel = "Sem categoria";

interface CategoryFieldProps {
  categories: Category[];
  categoryId: string | null;
  onChange: (categoryId: string | null) => void;
  hint: string | undefined;
}

export function CategoryField({ categories, categoryId, onChange, hint }: CategoryFieldProps) {
  const id = useId();
  const hintId = useId();
  const selected = categories.find((category) => category.id === categoryId);

  return (
    <Field>
      <FieldLabel htmlFor={id}>Categoria</FieldLabel>
      <Select
        value={categoryId ?? none}
        onValueChange={(value) => onChange(value === none ? null : value)}
      >
        <SelectTrigger id={id} aria-describedby={hint ? hintId : undefined} className="w-full">
          <SelectValue>
            {selected ? (
              <>
                <ColorDot color={selected.color} />
                <span className="truncate">{selected.name}</span>
              </>
            ) : (
              noneLabel
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectItem value={none}>{noneLabel}</SelectItem>
          {categories.map((category) => (
            <SelectItem key={category.id} value={category.id}>
              <ColorDot color={category.color} />
              {category.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint && <FieldDescription id={hintId}>{hint}</FieldDescription>}
    </Field>
  );
}
