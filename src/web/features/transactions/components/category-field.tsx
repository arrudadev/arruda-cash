import { Plus } from "lucide-react";
import { useId } from "react";
import { ColorDot } from "@/features/categories/components/color-dot";
import type { Category } from "@/features/categories/lib/categories";
import { Field, FieldDescription, FieldLabel } from "@/global/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/global/components/ui/select";

const none = "none";
const noneLabel = "Sem categoria";
/** An option that is an action, which no category ID can be mistaken for. */
const create = "create";

interface CategoryFieldProps {
  categories: Category[];
  categoryId: string | null;
  onChange: (categoryId: string | null) => void;
  onCreate: () => void;
  hint: string | undefined;
}

export function CategoryField({
  categories,
  categoryId,
  onChange,
  onCreate,
  hint,
}: CategoryFieldProps) {
  const id = useId();
  const hintId = useId();
  const selected = categories.find((category) => category.id === categoryId);

  return (
    <Field>
      <FieldLabel htmlFor={id}>Categoria</FieldLabel>
      <Select
        value={categoryId ?? none}
        onValueChange={(value) => {
          if (value === create) {
            onCreate();
          } else {
            onChange(value === none ? null : value);
          }
        }}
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
          <SelectSeparator />
          <SelectItem value={create}>
            <Plus aria-hidden className="self-center" />
            Criar categoria
          </SelectItem>
        </SelectContent>
      </Select>
      {hint && <FieldDescription id={hintId}>{hint}</FieldDescription>}
    </Field>
  );
}
