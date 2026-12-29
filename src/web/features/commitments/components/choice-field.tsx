import { useId } from "react";
import { Field, FieldTitle } from "@/global/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/global/components/ui/toggle-group";

interface ChoiceFieldProps<Value extends string> {
  label: string;
  value: Value;
  options: { value: Value; label: string }[];
  onChange: (value: Value) => void;
}

/** A choice between a few options that are all in sight. */
export function ChoiceField<Value extends string>({
  label,
  value,
  options,
  onChange,
}: ChoiceFieldProps<Value>) {
  const labelId = useId();

  return (
    <Field>
      <FieldTitle id={labelId}>{label}</FieldTitle>
      <ToggleGroup
        aria-labelledby={labelId}
        value={[value]}
        // Pressing the chosen one would leave none.
        onValueChange={([next]) => next && onChange(next as Value)}
        spacing={1}
        className="w-full bg-muted p-[3px]"
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            className="h-9.5 flex-1 rounded-md border border-transparent text-muted-foreground hover:bg-transparent aria-pressed:border-input aria-pressed:bg-input/30 aria-pressed:text-foreground md:h-7.5"
          >
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Field>
  );
}
