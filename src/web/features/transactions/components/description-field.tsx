import { useId } from "react";
import { Field, FieldDescription, FieldLabel } from "@/global/components/ui/field";
import { Input } from "@/global/components/ui/input";
import { maxDescriptionLength } from "../lib/transactions";

interface DescriptionFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** What is shown when the field is left empty. */
  bankDescription: string;
}

export function DescriptionField({ value, onChange, bankDescription }: DescriptionFieldProps) {
  const id = useId();
  const hintId = useId();

  return (
    <Field>
      <FieldLabel htmlFor={id}>Descrição</FieldLabel>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxDescriptionLength}
        placeholder="Igual à do banco"
        autoComplete="off"
        aria-describedby={hintId}
      />
      <FieldDescription id={hintId} className="wrap-anywhere">
        No banco: {bankDescription}
      </FieldDescription>
    </Field>
  );
}
