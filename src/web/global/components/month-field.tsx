import { useId } from "react";
import { MonthPicker } from "@/global/components/month-picker";
import { Field, FieldTitle } from "@/global/components/ui/field";

interface MonthFieldProps {
  label: string;
  month: string;
  onChange: (month: string) => void;
}

export function MonthField({ label, month, onChange }: MonthFieldProps) {
  const labelId = useId();

  return (
    <Field aria-labelledby={labelId}>
      <FieldTitle id={labelId}>{label}</FieldTitle>
      <MonthPicker label={label} month={month} onChange={onChange} className="justify-start" />
    </Field>
  );
}
