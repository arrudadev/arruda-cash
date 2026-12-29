import { CircleAlert, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { type AccountsOverview, findAccount, nameOf } from "@/features/accounts/lib/accounts";
import { SidePanel } from "@/global/components/side-panel";
import { Alert, AlertDescription, AlertTitle } from "@/global/components/ui/alert";
import { Button } from "@/global/components/ui/button";
import { Spinner } from "@/global/components/ui/spinner";
import { formatDay } from "@/global/lib/dates";
import { useKeepTransaction } from "../hooks/use-review-transaction";
import { reviewErrorMessage } from "../lib/error-message";
import { descriptionOf, formatAmount, type Transaction } from "../lib/transactions";
import { RemoveDialog } from "./remove-dialog";

interface ReviewPanelProps {
  /** Kept while the panel closes, so that it does not empty on the way out. */
  transaction: Transaction | undefined;
  overview: AccountsOverview;
  open: boolean;
  onClose: () => void;
}

export function ReviewPanel({ transaction, overview, open, onClose }: ReviewPanelProps) {
  const keep = useKeepTransaction();
  const [removing, setRemoving] = useState(false);
  const account = transaction && findAccount(overview, transaction.accountId);

  function close() {
    keep.reset();
    setRemoving(false);
    onClose();
  }

  return (
    <SidePanel
      open={open}
      onOpenChange={(next) => {
        if (!next && !keep.isPending) {
          close();
        }
      }}
      title={transaction ? descriptionOf(transaction) : ""}
      {...(transaction && {
        description: [formatDay(transaction.date), account && nameOf(account)]
          .filter(Boolean)
          .join(", "),
      })}
      onSubmit={() => {
        if (transaction && !keep.isPending) {
          keep.mutate(transaction.id, { onSuccess: close });
        }
      }}
      footer={
        <>
          <Button
            variant="destructive"
            disabled={keep.isPending}
            onClick={() => {
              keep.reset();
              setRemoving(true);
            }}
          >
            Remover
          </Button>
          <Button type="submit" disabled={keep.isPending}>
            {keep.isPending && <Spinner aria-hidden />}
            Manter
          </Button>
        </>
      }
    >
      {keep.error && (
        <Alert variant="destructive" className="shrink-0 px-4 py-3 has-[>svg]:gap-x-3">
          <CircleAlert aria-hidden />
          <AlertTitle>Não foi possível manter</AlertTitle>
          <AlertDescription>{reviewErrorMessage(keep.error)}</AlertDescription>
        </Alert>
      )}
      {transaction && (
        <>
          <p className="text-2xl font-semibold tracking-tight tabular-nums">
            {formatAmount(transaction.amountCents)}
          </p>
          {transaction.ownDescription && (
            <p className="wrap-anywhere text-muted-foreground">
              No banco: {transaction.description}
            </p>
          )}
          <div className="flex items-start gap-3 rounded-lg border bg-card px-4 py-3">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <p>O banco não mostra mais este lançamento. Ele pode ter sido cancelado.</p>
          </div>
          <RemoveDialog
            transaction={transaction}
            open={removing}
            onOpenChange={setRemoving}
            onRemoved={close}
          />
        </>
      )}
    </SidePanel>
  );
}
