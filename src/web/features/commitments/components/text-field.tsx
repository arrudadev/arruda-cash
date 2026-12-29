import { type ComponentProps, type ReactNode, useId } from "react";
import { Field, FieldError, FieldLabel } from "@/global/components/ui/field";
import { Input } from "@/global/components/ui/input";

interface TextFieldProps extends ComponentProps<typeof Input> {
  label: string;
  /** Why what was typed cannot be saved. */
  error?: string | undefined;
  /** What the value is in, such as a currency, shown inside the field. */
  unit?: ReactNode;
}

export function TextField({ label, error, unit, ...props }: TextFieldProps) {
  const id = useId();
  const errorId = useId();

  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        {unit && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-base text-muted-foreground md:text-sm"
          >
            {unit}
          </span>
        )}
        <Input
          {...props}
          id={id}
          autoComplete="off"
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          {...(unit && { className: "pl-10" })}
        />
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </Field>
  );
}
