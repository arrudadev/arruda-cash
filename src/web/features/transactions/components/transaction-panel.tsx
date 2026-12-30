import { useState } from "react";
import { type AccountsOverview, findAccount, nameOf } from "@/features/accounts/lib/accounts";
import { CategoryPanel } from "@/features/categories/components/category-panel";
import type { Category } from "@/features/categories/lib/categories";
import { TransactionRuleFields } from "@/features/rules/components/transaction-rule-fields";
import { useRulePreview } from "@/features/rules/hooks/use-rule-preview";
import { useSaveRule } from "@/features/rules/hooks/use-save-rule";
import { ruleErrorMessage } from "@/features/rules/lib/error-message";
import { hasEnoughText, type RuleResult, suggestRuleText } from "@/features/rules/lib/rules";
import { MonthField } from "@/global/components/month-field";
import { SaveError } from "@/global/components/save-error";
import { SidePanel } from "@/global/components/side-panel";
import { SwitchField } from "@/global/components/switch-field";
import { Button } from "@/global/components/ui/button";
import { Spinner } from "@/global/components/ui/spinner";
import { currentMonth, formatDate, formatMonthName } from "@/global/lib/dates";
import { useCorrectTransaction } from "../hooks/use-correct-transaction";
import { useMoveTransaction } from "../hooks/use-move-transaction";
import { useRenameTransaction } from "../hooks/use-rename-transaction";
import { changeErrorMessage, correctionErrorMessage } from "../lib/error-message";
import {
  type Correction,
  countedMonth,
  formatAmount,
  type IgnoredReason,
  type Transaction,
  toOwnDescription,
  toOwnMonth,
} from "../lib/transactions";
import { CategoryField } from "./category-field";
import { DescriptionField } from "./description-field";
import { ReasonField } from "./reason-field";

interface Draft {
  description: string;
  month: string;
  counts: boolean;
  categoryId: string | null;
  reason: IgnoredReason | null;
  createsRule: boolean;
  ruleText: string;
  applyToOthers: boolean;
}

export interface Opened {
  transaction: Transaction;
}

interface TransactionPanelProps {
  /** A new object each time one is opened, so that the fields start from what is saved. Kept while it closes. */
  opened: Opened | undefined;
  overview: AccountsOverview;
  categories: Category[];
  open: boolean;
  onClose: () => void;
}

export function TransactionPanel({
  opened,
  overview,
  categories,
  open,
  onClose,
}: TransactionPanelProps) {
  const rename = useRenameTransaction();
  const move = useMoveTransaction();
  const correct = useCorrectTransaction();
  const saveRule = useSaveRule();
  const [edited, setEdited] = useState<{ of: Opened; draft: Draft }>();
  // The name or the month may be saved while what comes after them fails.
  const [stored, setStored] = useState<{ of: Opened; changes: Partial<Transaction> }>();
  const [creating, setCreating] = useState(false);
  const transaction = opened?.transaction;
  const current = transaction && {
    ...transaction,
    ...(stored?.of === opened && stored?.changes),
  };
  const saved = savedDraft(current);
  const draft = edited && edited.of === opened ? edited.draft : saved;
  const correction = toCorrection(draft);
  const ruleResult = toRuleResult(correction);
  const newRule = draft.createsRule ? ruleResult : undefined;
  const search = useRulePreview(draft.ruleText, {
    transactionId: transaction?.id,
    paused: !open || !newRule,
  });
  // Without a preview, the API still refuses words that the transaction does not have.
  const takesIt =
    hasEnoughText(draft.ruleText) &&
    (search.failed || (!search.updating && !!search.preview?.matches));
  const canSave = !!correction && (!newRule || takesIt);
  const pending = rename.isPending || move.isPending || correct.isPending || saveRule.isPending;
  const changeFailure = rename.error ?? move.error;
  const failure = newRule ? saveRule.error : correct.error;

  function change(changes: Partial<Draft>) {
    if (opened) {
      setEdited({ of: opened, draft: { ...draft, ...changes } });
    }
  }

  function resetFailures() {
    rename.reset();
    move.reset();
    correct.reset();
    saveRule.reset();
  }

  function close() {
    resetFailures();
    setCreating(false);
    onClose();
  }

  function remember(of: Opened, changes: Partial<Transaction>) {
    setStored((previous) => ({
      of,
      changes: { ...(previous?.of === of && previous.changes), ...changes },
    }));
  }

  function submit() {
    if (!opened || !current || !correction || !canSave || pending) {
      return;
    }
    resetFailures();
    const { id, description, ownDescription } = current;
    const typed = toOwnDescription(draft.description, description);
    if (typed === ownDescription) {
      saveMonth(opened, current, correction);
      return;
    }
    rename.mutate(
      { id, description: typed },
      {
        onSuccess: () => {
          remember(opened, { ownDescription: typed });
          saveMonth(opened, current, correction);
        },
      },
    );
  }

  function saveMonth(of: Opened, shown: Transaction, result: Correction) {
    const { id, date } = shown;
    if (draft.month === countedMonth(shown)) {
      saveResult(id, result);
      return;
    }
    const ownMonth = toOwnMonth(draft.month, date);
    move.mutate(
      { id, month: ownMonth },
      {
        onSuccess: () => {
          remember(of, { ownMonth });
          saveResult(id, result);
        },
      },
    );
  }

  function saveResult(id: string, result: Correction) {
    // The API gives the transaction the result of the rule, so it is not corrected apart.
    if (newRule) {
      saveRule.mutate(
        {
          text: draft.ruleText.trim(),
          apply: draft.applyToOthers && search.preview?.changes !== 0,
          transactionId: id,
          ...newRule,
        },
        { onSuccess: close },
      );
      return;
    }
    // Saving counts as corrected by hand, which no rule changes, so what is left as it was is not saved.
    if (isSame(result, toCorrection(saved))) {
      close();
      return;
    }
    correct.mutate({ id, correction: result }, { onSuccess: close });
  }

  return (
    <SidePanel
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) {
          close();
        }
      }}
      title={current?.ownDescription ?? current?.description ?? ""}
      {...(transaction && { description: summaryOf(transaction, overview) })}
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
          <Button variant="outline" disabled={pending} onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" disabled={pending || !canSave}>
            {pending && <Spinner aria-hidden />}
            Salvar
          </Button>
        </>
      }
    >
      {changeFailure ? (
        <SaveError message={changeErrorMessage(changeFailure)} />
      ) : (
        failure && (
          <SaveError message={correctionErrorMessage(failure) ?? ruleErrorMessage(failure)} />
        )
      )}
      {transaction && (
        <>
          <DescriptionField
            value={draft.description}
            onChange={(description) => change({ description })}
            bankDescription={transaction.description}
            installmentId={transaction.installment ? transaction.id : undefined}
          />
          <MonthField
            label="Conta em"
            month={draft.month}
            onChange={(month) => change({ month })}
            hint="O mês em que entra nos totais. A data não muda."
          />
          <SwitchField
            label="Contar nos totais"
            description={
              draft.counts
                ? "Entra nas despesas e nos gráficos."
                : "Continua na lista, mas fora dos totais."
            }
            checked={draft.counts}
            onCheckedChange={(counts) => change({ counts })}
          />
          {draft.counts ? (
            <CategoryField
              categories={categories}
              categoryId={draft.categoryId}
              onChange={(categoryId) => change({ categoryId })}
              onCreate={() => setCreating(true)}
              hint={
                transaction.amountCents > 0
                  ? `Diminui o gasto desta categoria em ${formatMonthName(draft.month)}.`
                  : undefined
              }
            />
          ) : (
            <ReasonField reason={draft.reason} onChange={(reason) => change({ reason })} />
          )}
          {ruleResult && (
            <TransactionRuleFields
              checked={draft.createsRule}
              onCheckedChange={(createsRule) => change({ createsRule })}
              text={draft.ruleText}
              onTextChange={(ruleText) => change({ ruleText })}
              apply={draft.applyToOthers}
              onApplyChange={(applyToOthers) => change({ applyToOthers })}
              search={search}
            />
          )}
        </>
      )}
    </SidePanel>
  );
}

function savedDraft(transaction: Transaction | undefined): Draft {
  return {
    description: transaction?.ownDescription ?? "",
    month: transaction ? countedMonth(transaction) : currentMonth(),
    counts: !transaction?.ignoredReason,
    categoryId: transaction?.categoryId ?? null,
    reason: transaction?.ignoredReason ?? null,
    createsRule: false,
    ruleText: suggestRuleText(transaction?.description ?? ""),
    applyToOthers: true,
  };
}

function isSame(first: Correction, second: Correction | undefined) {
  return JSON.stringify(first) === JSON.stringify(second);
}

function toCorrection({ counts, categoryId, reason }: Draft): Correction | undefined {
  if (counts) {
    return { categoryId };
  }
  return reason ? { ignoredReason: reason } : undefined;
}

// A rule cannot give "no category".
function toRuleResult(correction: Correction | undefined): RuleResult | undefined {
  if (!correction || "ignoredReason" in correction) {
    return correction;
  }
  return correction.categoryId ? { categoryId: correction.categoryId } : undefined;
}

function summaryOf(
  { amountCents, date, installment, accountId }: Transaction,
  overview: AccountsOverview,
) {
  const account = findAccount(overview, accountId);
  const detail = installment
    ? `parcela ${installment.number} de ${installment.total}`
    : account && nameOf(account);
  return [`${formatAmount(amountCents)} em ${formatDate(date)}`, detail].filter(Boolean).join(", ");
}
