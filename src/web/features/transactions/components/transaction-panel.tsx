import { type ComponentProps, useRef, useState } from "react";
import { type AccountsOverview, findAccount, nameOf } from "@/features/accounts/lib/accounts";
import { CategoryPanel } from "@/features/categories/components/category-panel";
import type { Category } from "@/features/categories/lib/categories";
import { type OpenedRule, RulePanel } from "@/features/rules/components/rule-panel";
import { TransactionRuleFields } from "@/features/rules/components/transaction-rule-fields";
import { TransactionRules } from "@/features/rules/components/transaction-rules";
import { useMatchingRules } from "@/features/rules/hooks/use-matching-rules";
import { useRulePreview } from "@/features/rules/hooks/use-rule-preview";
import { useRules } from "@/features/rules/hooks/use-rules";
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

interface Edited {
  of: Opened;
  changes: Partial<Draft>;
  /** The result that was saved when the one of the panel was last changed. */
  from: Correction | undefined;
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
  /** Where the focus goes on closing, when the row that opened it may be gone by then. */
  finalFocus?: ComponentProps<typeof SidePanel>["finalFocus"];
}

export function TransactionPanel({
  opened,
  overview,
  categories,
  open,
  onClose,
  finalFocus,
}: TransactionPanelProps) {
  const rename = useRenameTransaction();
  const move = useMoveTransaction();
  const correct = useCorrectTransaction();
  const saveRule = useSaveRule();
  // As recent as the matching rules, or one made elsewhere would be missing from the list.
  const rules = useRules({ paused: !open, fresh: true });
  const [edited, setEdited] = useState<Edited>();
  // The name or the month may be saved while what comes after them fails.
  const [stored, setStored] = useState<{ of: Opened; changes: Partial<Transaction> }>();
  const [creating, setCreating] = useState(false);
  const [editingRule, setEditingRule] = useState<{ opened: OpenedRule; open: boolean }>();
  const ruleRow = useRef<Element | null>(null);
  const rulesArea = useRef<HTMLDivElement>(null);
  const [opening, setOpening] = useState({ of: opened, number: 0 });
  if (opening.of !== opened) {
    setOpening({ of: opened, number: opening.number + 1 });
  }
  const transaction = opened?.transaction;
  const matching = useMatchingRules(transaction?.id, { opening: opening.number, paused: !open });
  const current = transaction && {
    ...transaction,
    // A rule saved over this panel may have changed it.
    ...(matching.data && {
      categoryId: matching.data.categoryId,
      ignoredReason: matching.data.ignoredReason,
    }),
    ...(stored?.of === opened && stored?.changes),
  };
  const saved = savedDraft(current);
  const edits = edited && edited.of === opened ? edited : undefined;
  const draft = draftOf(saved, edits);
  const correction = toCorrection(draft);
  const ruleResult = toRuleResult(correction);
  const newRule = draft.createsRule ? ruleResult : undefined;
  const search = useRulePreview(draft.ruleText, {
    transactionId: transaction?.id,
    // Asking again when the panel of a rule closes, as what it saved changes what is found.
    paused: !open || !newRule || !!editingRule?.open,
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
    if (!opened) {
      return;
    }
    // The category and the reason are one choice, so they are kept together.
    const choosesResult = "counts" in changes || "categoryId" in changes || "reason" in changes;
    const { counts, categoryId, reason } = { ...draft, ...changes };
    setEdited({
      of: opened,
      changes: {
        ...edits?.changes,
        ...changes,
        ...(choosesResult && { counts, categoryId, reason }),
      },
      from: choosesResult ? toCorrection(saved) : edits?.from,
    });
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
    setEditingRule(undefined);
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
      {...(finalFocus && { finalFocus })}
      onSubmit={submit}
      overlay={
        <>
          <CategoryPanel
            category={undefined}
            open={creating}
            onClose={() => setCreating(false)}
            onCreated={(categoryId) => change({ categoryId })}
          />
          <RulePanel
            opened={editingRule?.opened}
            categories={categories}
            open={!!editingRule?.open}
            onClose={() => setEditingRule((current) => current && { ...current, open: false })}
            // Deleting the rule, or moving it to another category, takes its row away.
            finalFocus={() => ruleRow.current?.isConnected || rulesArea.current}
          />
        </>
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
                : "Fica fora dos totais, na aba Ignorados."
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
          <div
            ref={rulesArea}
            tabIndex={-1}
            className="flex flex-col gap-6 rounded-xl outline-none empty:hidden focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <TransactionRules
              key={opening.number}
              rules={rules.data}
              matchingIds={matching.data?.ruleIds}
              result={ruleResult}
              categories={categories}
              failed={(rules.isError && !rules.data) || (matching.isError && !matching.data)}
              retrying={rules.isFetching || matching.isFetching}
              onRetry={() => {
                void rules.refetch();
                void matching.refetch();
              }}
              onOpen={(rule) => {
                ruleRow.current = document.activeElement;
                resetFailures();
                setEditingRule({ opened: { rule }, open: true });
              }}
            />
          </div>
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

// A result left as it was found follows the one that a rule gave meanwhile, like a field never touched.
function draftOf(saved: Draft, edited: Edited | undefined): Draft {
  const draft = { ...saved, ...edited?.changes };
  const result = toCorrection(saved);
  const follows =
    !!edited?.from && !isSame(edited.from, result) && isSame(edited.from, toCorrection(draft));
  const { counts, categoryId, reason } = saved;
  return follows ? { ...draft, counts, categoryId, reason } : draft;
}

function isSame(first: Correction | undefined, second: Correction | undefined) {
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
