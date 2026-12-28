import { useId, useRef, useState } from "react";
import { CategoryPanel } from "@/features/categories/components/category-panel";
import type { Category } from "@/features/categories/lib/categories";
import { CategoryField } from "@/features/transactions/components/category-field";
import { ReasonField } from "@/features/transactions/components/reason-field";
import type { IgnoredReason } from "@/features/transactions/lib/transactions";
import { SaveError } from "@/global/components/save-error";
import { SidePanel } from "@/global/components/side-panel";
import { Button } from "@/global/components/ui/button";
import { Field, FieldDescription, FieldLabel, FieldTitle } from "@/global/components/ui/field";
import { Input } from "@/global/components/ui/input";
import { Separator } from "@/global/components/ui/separator";
import { Spinner } from "@/global/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/global/components/ui/toggle-group";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { plural } from "@/global/lib/plural";
import { useRules } from "../hooks/use-rules";
import { useSaveRule } from "../hooks/use-save-rule";
import { ruleErrorMessage } from "../lib/error-message";
import { hasEnoughText, maxRuleLength, type Rule, type RuleResult } from "../lib/rules";
import { DeleteRuleDialog } from "./delete-rule-dialog";
import { RulePreview } from "./rule-preview";

interface Draft {
  text: string;
  kind: "category" | "ignore";
  categoryId: string | null;
  reason: IgnoredReason | null;
  apply: boolean;
}

export interface OpenedRule {
  /** `undefined` to add one. */
  rule?: Rule | undefined;
}

interface RulePanelProps {
  /** A new object each time one is opened, so that the fields start from what is saved. Kept while it closes. */
  opened: OpenedRule | undefined;
  categories: Category[];
  open: boolean;
  onClose: () => void;
}

export function RulePanel({ opened, categories, open, onClose }: RulePanelProps) {
  const isMobile = useIsMobile();
  const save = useSaveRule();
  const rules = useRules();
  const textRef = useRef<HTMLInputElement>(null);
  const textId = useId();
  const textHintId = useId();
  const kindId = useId();
  const [edited, setEdited] = useState<{ of: OpenedRule; draft: Draft }>();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const rule = opened?.rule;
  const draft = edited && edited.of === opened ? edited.draft : initialDraft(rule);
  const result = toResult(draft);
  const isValid = hasEnoughText(draft.text);
  // The rule may have categorized more since the panel opened.
  const current = rules.data?.find(({ id }) => id === rule?.id) ?? rule;

  function change(changes: Partial<Draft>) {
    if (opened) {
      setEdited({ of: opened, draft: { ...draft, ...changes } });
    }
  }

  function close() {
    save.reset();
    setCreating(false);
    setDeleting(false);
    onClose();
  }

  function submit() {
    if (!result || !isValid || save.isPending) {
      return;
    }
    save.mutate(
      { id: rule?.id, text: draft.text.trim(), apply: draft.apply, ...result },
      { onSuccess: close },
    );
  }

  return (
    <SidePanel
      open={open}
      onOpenChange={(next) => {
        if (!next && !save.isPending) {
          close();
        }
      }}
      title={rule ? rule.text : "Nova regra"}
      description={current ? countOf(current) : "Vale para os próximos lançamentos importados."}
      {...(!isMobile && !rule && { initialFocus: textRef })}
      onSubmit={submit}
      overlay={
        <CategoryPanel
          category={undefined}
          open={creating}
          onClose={() => setCreating(false)}
          onCreated={(categoryId) => change({ categoryId })}
        />
      }
      footer={
        <>
          <Button variant="outline" disabled={save.isPending} onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || !result || !isValid}>
            {save.isPending && <Spinner aria-hidden />}
            {rule ? "Salvar" : "Criar regra"}
          </Button>
        </>
      }
    >
      {save.error && <SaveError message={ruleErrorMessage(save.error)} />}
      <Field>
        <FieldLabel htmlFor={textId}>Quando a descrição contém</FieldLabel>
        <Input
          ref={textRef}
          id={textId}
          value={draft.text}
          onChange={(event) => change({ text: event.target.value })}
          maxLength={maxRuleLength}
          autoComplete="off"
          aria-describedby={isValid ? undefined : textHintId}
        />
        {!isValid && (
          <FieldDescription id={textHintId}>Pelo menos 2 letras ou números.</FieldDescription>
        )}
      </Field>
      <Field>
        <FieldTitle id={kindId}>O que fazer</FieldTitle>
        <ToggleGroup
          aria-labelledby={kindId}
          value={[draft.kind]}
          onValueChange={([kind]) => kind && change({ kind: kind as Draft["kind"] })}
          spacing={1}
          className="w-full bg-muted p-[3px]"
        >
          <KindItem value="category" label="Categorizar" />
          <KindItem value="ignore" label="Não contar" />
        </ToggleGroup>
      </Field>
      {draft.kind === "category" ? (
        <CategoryField
          required
          categories={categories}
          categoryId={draft.categoryId}
          onChange={(categoryId) => change({ categoryId })}
          onCreate={() => setCreating(true)}
        />
      ) : (
        <ReasonField reason={draft.reason} onChange={(reason) => change({ reason })} />
      )}
      {opened && isValid && (
        <RulePreview
          // Each time the panel opens, the preview starts from its text, and not from the one typed before.
          key={rule?.id ?? "new"}
          text={draft.text}
          ruleId={rule?.id}
          apply={draft.apply}
          onApplyChange={(apply) => change({ apply })}
        />
      )}
      {current && (
        <>
          <Separator />
          <Button
            variant="destructive"
            className="md:self-start"
            disabled={save.isPending}
            onClick={() => {
              save.reset();
              setDeleting(true);
            }}
          >
            Excluir
          </Button>
          <DeleteRuleDialog
            rule={current}
            open={deleting}
            onOpenChange={setDeleting}
            onDeleted={close}
          />
        </>
      )}
    </SidePanel>
  );
}

function KindItem({ value, label }: { value: Draft["kind"]; label: string }) {
  return (
    <ToggleGroupItem
      value={value}
      className="h-9.5 flex-1 rounded-md border border-transparent text-muted-foreground hover:bg-transparent aria-pressed:border-input aria-pressed:bg-input/30 aria-pressed:text-foreground md:h-7.5"
    >
      {label}
    </ToggleGroupItem>
  );
}

function initialDraft(rule: Rule | undefined): Draft {
  return {
    text: rule?.text ?? "",
    kind: rule?.ignoredReason ? "ignore" : "category",
    categoryId: rule?.categoryId ?? null,
    reason: rule?.ignoredReason ?? null,
    // What a rule already categorized changes only if asked.
    apply: !rule,
  };
}

function toResult({ kind, categoryId, reason }: Draft): RuleResult | undefined {
  if (kind === "category") {
    return categoryId ? { categoryId } : undefined;
  }
  return reason ? { ignoredReason: reason } : undefined;
}

function countOf({ ignoredReason, transactionCount }: Rule) {
  const count = plural(transactionCount, "lançamento", "lançamentos");
  if (ignoredReason) {
    return transactionCount ? `Aplicada a ${count}` : "Ainda não aplicada a lançamentos";
  }
  return transactionCount ? `Categorizou ${count}` : "Ainda não categorizou lançamentos";
}
