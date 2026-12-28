import { cn } from "cn";
import { useId } from "react";
import { formatDate } from "@/features/transactions/lib/dates";
import { formatAmount } from "@/features/transactions/lib/transactions";
import { Checkbox } from "@/global/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/global/components/ui/field";
import { Separator } from "@/global/components/ui/separator";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { useRulePreview } from "../hooks/use-rule-preview";
import type { RulePreview as Preview } from "../lib/rules";

interface RulePreviewProps {
  text: string;
  /** The rule being edited, if any. */
  ruleId: string | undefined;
  apply: boolean;
  onApplyChange: (apply: boolean) => void;
}

/** Only for a `text` with enough letters or digits. */
export function RulePreview({ text, ruleId, apply, onApplyChange }: RulePreviewProps) {
  const isMobile = useIsMobile();
  const { preview, updating, failed } = useRulePreview(text, { ruleId });
  const id = useId();
  const hintId = useId();

  return (
    <>
      <Separator />
      <div
        aria-live="polite"
        aria-busy={updating}
        className={cn(
          "flex flex-col gap-3 transition-opacity",
          updating && preview && "opacity-50",
        )}
      >
        <p className={cn("text-sm", isMobile ? "text-muted-foreground" : "font-medium")}>
          {summaryOf(preview, failed)}
          {isMobile && preview && "."}
        </p>
        {!isMobile && !!preview?.latest.length && (
          <ul className="flex flex-col gap-3">
            {preview.latest.map((transaction) => (
              <li key={transaction.id} className="flex justify-between gap-4 text-sm">
                <span className="text-muted-foreground">{formatDate(transaction.date)}</span>
                <span className="tabular-nums">{formatAmount(transaction.amountCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {preview?.changes !== 0 && (
        <Field orientation="horizontal">
          <Checkbox
            id={id}
            checked={apply}
            onCheckedChange={onApplyChange}
            aria-describedby={hintId}
          />
          <FieldContent>
            <FieldLabel htmlFor={id}>{applyLabel(preview?.changes, !!ruleId)}</FieldLabel>
            <FieldDescription id={hintId}>O que você corrigiu à mão não muda.</FieldDescription>
          </FieldContent>
        </Field>
      )}
    </>
  );
}

function summaryOf(preview: Preview | undefined, failed: boolean) {
  if (!preview) {
    return failed ? "Não foi possível ver o que a regra encontra." : "Procurando lançamentos…";
  }
  if (!preview.found) {
    return "Não encontra nenhum lançamento já importado";
  }
  return preview.found === 1
    ? "Encontra 1 lançamento já importado"
    : `Encontra ${preview.found} lançamentos já importados`;
}

function applyLabel(changes: number | undefined, editing: boolean) {
  if (changes === undefined) {
    return "Aplicar aos lançamentos já importados";
  }
  if (changes === 1) {
    return editing ? "Aplicar ao lançamento já importado" : "Aplicar ao lançamento";
  }
  return `Aplicar aos ${changes} lançamentos${editing ? " já importados" : ""}`;
}
