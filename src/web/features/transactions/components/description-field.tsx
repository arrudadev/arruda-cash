import { useId } from "react";
import { Field, FieldDescription, FieldLabel } from "@/global/components/ui/field";
import { Input } from "@/global/components/ui/input";
import { usePurchase } from "../hooks/use-purchase";
import { maxDescriptionLength } from "../lib/transactions";

interface DescriptionFieldProps {
  value: string;
  onChange: (value: string) => void;
  bankDescription: string;
  installmentId?: string | undefined;
}

export function DescriptionField({
  value,
  onChange,
  bankDescription,
  installmentId,
}: DescriptionFieldProps) {
  const id = useId();
  const hintId = useId();
  const reachId = useId();
  const purchase = usePurchase(installmentId);
  const reach = installmentId && !purchase.isPending ? describeReach(purchase.data) : undefined;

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
        aria-describedby={reach ? `${hintId} ${reachId}` : hintId}
      />
      <FieldDescription id={hintId} className="wrap-anywhere">
        No banco: {bankDescription}
      </FieldDescription>
      {reach && <FieldDescription id={reachId}>{reach}</FieldDescription>}
    </Field>
  );
}

function describeReach(purchase: { namesAll: boolean } | undefined) {
  if (!purchase) {
    return "O nome pode valer para todas as parcelas desta compra.";
  }
  return purchase.namesAll
    ? "O nome vale para todas as parcelas desta compra, também as que ainda vão chegar. Apagá-lo volta ao do banco em todas."
    : "Há outra compra igual a esta nesta conta, então o nome vale só para esta parcela.";
}
