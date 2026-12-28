import { useId } from "react";
import { Field, FieldLabel } from "@/global/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/global/components/ui/select";
import { type IgnoredReason, ignoredReasons } from "../lib/transactions";

interface ReasonFieldProps {
  reason: IgnoredReason | null;
  onChange: (reason: IgnoredReason | null) => void;
}

export function ReasonField({ reason, onChange }: ReasonFieldProps) {
  const id = useId();

  return (
    <Field>
      <FieldLabel htmlFor={id}>Motivo</FieldLabel>
      <Select value={reason} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue>
            {reason ? (
              ignoredReasons[reason]
            ) : (
              <span className="text-muted-foreground">Escolha um motivo</span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {Object.entries(ignoredReasons).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
