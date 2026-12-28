import { type ComponentProps, useId } from "react";
import { Field, FieldContent, FieldDescription, FieldTitle } from "@/global/components/ui/field";
import { Switch } from "@/global/components/ui/switch";

interface SwitchFieldProps
  extends Pick<
    ComponentProps<typeof Switch>,
    "name" | "checked" | "defaultChecked" | "onCheckedChange" | "disabled"
  > {
  label: string;
  description: string;
}

export function SwitchField({ label, description, ...props }: SwitchFieldProps) {
  const labelId = useId();
  const descriptionId = useId();

  return (
    <Field orientation="horizontal" data-disabled={props.disabled}>
      <FieldContent>
        <FieldTitle id={labelId}>{label}</FieldTitle>
        <FieldDescription id={descriptionId}>{description}</FieldDescription>
      </FieldContent>
      <Switch
        {...props}
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        // Makes the touch target 44 px high.
        className="max-md:after:-inset-y-3.25"
      />
    </Field>
  );
}
