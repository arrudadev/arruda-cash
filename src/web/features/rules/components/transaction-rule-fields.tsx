import { cn } from "cn";
import { useId } from "react";
import { Checkbox } from "@/global/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/global/components/ui/field";
import { Input } from "@/global/components/ui/input";
import { Separator } from "@/global/components/ui/separator";
import type { useRulePreview } from "../hooks/use-rule-preview";
import { hasEnoughText, maxRuleLength } from "../lib/rules";

interface TransactionRuleFieldsProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  text: string;
  onTextChange: (text: string) => void;
  apply: boolean;
  onApplyChange: (apply: boolean) => void;
  /** What the text finds, asked with the transaction that the rule is made from. */
  search: ReturnType<typeof useRulePreview>;
}

export function TransactionRuleFields({
  checked,
  onCheckedChange,
  text,
  onTextChange,
  apply,
  onApplyChange,
  search: { preview, updating, failed },
}: TransactionRuleFieldsProps) {
  const id = useId();
  const textId = useId();
  const textHintId = useId();
  const applyId = useId();
  const applyHintId = useId();
  const enough = hasEnoughText(text);
  const others = preview?.changes;

  return (
    <>
      <Separator />
      <Field orientation="horizontal">
        <Checkbox id={id} checked={checked} onCheckedChange={onCheckedChange} />
        <FieldLabel htmlFor={id}>Criar uma regra para os próximos</FieldLabel>
      </Field>
      {checked && (
        <>
          <Field>
            <FieldLabel htmlFor={textId}>Quando a descrição contém</FieldLabel>
            <Input
              id={textId}
              value={text}
              onChange={(event) => onTextChange(event.target.value)}
              maxLength={maxRuleLength}
              autoComplete="off"
              aria-describedby={textHintId}
              aria-invalid={!enough || (!updating && preview?.matches === false)}
            />
            <FieldDescription
              id={textHintId}
              aria-live="polite"
              aria-busy={updating}
              className={cn("transition-opacity", enough && updating && preview && "opacity-50")}
            >
              {enough ? summaryOf(preview, failed) : "Pelo menos 2 letras ou números."}
            </FieldDescription>
          </Field>
          {enough && (preview ? !!others : failed) && (
            <Field orientation="horizontal">
              <Checkbox
                id={applyId}
                checked={apply}
                onCheckedChange={onApplyChange}
                aria-describedby={applyHintId}
              />
              <FieldContent>
                <FieldLabel htmlFor={applyId}>{applyLabel(others)}</FieldLabel>
                <FieldDescription id={applyHintId}>
                  O que você corrigiu à mão não muda.
                </FieldDescription>
              </FieldContent>
            </Field>
          )}
        </>
      )}
    </>
  );
}

function summaryOf(preview: ReturnType<typeof useRulePreview>["preview"], failed: boolean) {
  if (!preview) {
    return failed ? "Não foi possível ver o que a regra encontra." : "Procurando lançamentos…";
  }
  if (!preview.matches) {
    return "Este lançamento não tem essas palavras. Use parte da descrição do banco.";
  }
  const more = preview.found - 1;
  return more ? `Encontra este lançamento e mais ${more}.` : "Encontra só este lançamento.";
}

function applyLabel(others: number | undefined) {
  if (others === undefined) {
    return "Aplicar também aos outros";
  }
  return others === 1 ? "Aplicar também ao outro" : `Aplicar também aos outros ${others}`;
}
