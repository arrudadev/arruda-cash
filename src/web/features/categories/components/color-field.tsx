import { cn } from "cn";
import { useId, useState } from "react";
import { Field, FieldDescription, FieldTitle } from "@/global/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/global/components/ui/radio-group";
import { useCategories } from "../hooks/use-categories";
import { type CategoryColor, categoryColors, colors, leastUsedColor } from "../lib/categories";

export function ColorField({ current }: { current: CategoryColor | undefined }) {
  const { data: categories = [] } = useCategories();
  // Kept from when it opened: the list changes under the panel, as when the new category enters it.
  const [defaultValue] = useState(() => current ?? leastUsedColor(categories));
  const labelId = useId();
  const hintId = useId();

  return (
    <Field>
      <FieldTitle id={labelId}>Cor</FieldTitle>
      <RadioGroup
        name="color"
        defaultValue={defaultValue}
        aria-labelledby={labelId}
        aria-describedby={hintId}
        className="w-fit grid-cols-6 gap-1"
      >
        {categoryColors.map((color) => (
          <RadioGroupItem
            key={color}
            value={color}
            aria-label={colors[color].label}
            // The component replaces its children with its own dot, so the swatch is a pseudo-element.
            className={cn(
              "size-11 items-center justify-center rounded-lg border-2 border-transparent bg-transparent *:hidden before:size-6 before:rounded-full after:inset-0 dark:bg-transparent data-checked:border-foreground data-checked:bg-transparent dark:data-checked:bg-transparent",
              colors[color].swatch,
            )}
          />
        ))}
      </RadioGroup>
      <FieldDescription id={hintId}>Duas categorias podem ter a mesma cor.</FieldDescription>
    </Field>
  );
}
