import { useId } from "react";
import { MonthPicker } from "@/global/components/month-picker";
import { Field, FieldDescription, FieldTitle } from "@/global/components/ui/field";

interface MonthFieldProps {
  label: string;
  month: string;
  onChange: (month: string) => void;
  hint?: string;
}

export function MonthField({ label, month, onChange, hint }: MonthFieldProps) {
  const labelId = useId();

  return (
    <Field aria-labelledby={labelId}>
      <FieldTitle id={labelId}>{label}</FieldTitle>
      <MonthPicker label={label} month={month} onChange={onChange} className="justify-start" />
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  );
}
