import { useState } from "react";
import { type AccountsOverview, findAccount, nameOf } from "@/features/accounts/lib/accounts";
import { CategoryPanel } from "@/features/categories/components/category-panel";
import type { Category } from "@/features/categories/lib/categories";
import { SaveError } from "@/global/components/save-error";
import { SidePanel } from "@/global/components/side-panel";
import { SwitchField } from "@/global/components/switch-field";
import { Button } from "@/global/components/ui/button";
import { Spinner } from "@/global/components/ui/spinner";
import { useCorrectTransaction } from "../hooks/use-correct-transaction";
import { formatDate, formatMonthName } from "../lib/dates";
import { correctionErrorMessage } from "../lib/error-message";
import {
  type Correction,
  formatAmount,
  type IgnoredReason,
  type Transaction,
} from "../lib/transactions";
import { CategoryField } from "./category-field";
import { ReasonField } from "./reason-field";

interface Draft {
  counts: boolean;
  categoryId: string | null;
  reason: IgnoredReason | null;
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
  const save = useCorrectTransaction();
  const [edited, setEdited] = useState<{ of: Opened; draft: Draft }>();
  const [creating, setCreating] = useState(false);
  const transaction = opened?.transaction;
  const saved = savedDraft(transaction);
  const draft = edited && edited.of === opened ? edited.draft : saved;
  const correction = toCorrection(draft);

  function change(changes: Partial<Draft>) {
    if (opened) {
      setEdited({ of: opened, draft: { ...draft, ...changes } });
    }
  }

  function close() {
    save.reset();
    setCreating(false);
    onClose();
  }

  function submit() {
    if (!transaction || !correction || save.isPending) {
      return;
    }
    // Saving counts as corrected by hand, which no rule changes, so what is left as it was is not saved.
    if (isSame(correction, toCorrection(saved))) {
      close();
      return;
    }
    save.mutate({ id: transaction.id, correction }, { onSuccess: close });
  }

  return (
    <SidePanel
      open={open}
      onOpenChange={(next) => {
        if (!next && !save.isPending) {
          close();
        }
      }}
      title={transaction?.description ?? ""}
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
          <Button variant="outline" disabled={save.isPending} onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || !correction}>
            {save.isPending && <Spinner aria-hidden />}
            Salvar
          </Button>
        </>
      }
    >
      {save.error && <SaveError message={correctionErrorMessage(save.error)} />}
      {transaction && (
        <>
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
                  ? `Diminui o gasto desta categoria em ${formatMonthName(transaction.date)}.`
                  : undefined
              }
            />
          ) : (
            <ReasonField reason={draft.reason} onChange={(reason) => change({ reason })} />
          )}
        </>
      )}
    </SidePanel>
  );
}

function savedDraft(transaction: Transaction | undefined): Draft {
  return {
    counts: !transaction?.ignoredReason,
    categoryId: transaction?.categoryId ?? null,
    reason: transaction?.ignoredReason ?? null,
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
