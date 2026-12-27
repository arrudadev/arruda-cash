import { CircleAlert } from "lucide-react";
import { Alert, AlertTitle } from "@/global/components/ui/alert";
import { Button } from "@/global/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/global/components/ui/dialog";
import { Spinner } from "@/global/components/ui/spinner";
import { useRemoveTransaction } from "../hooks/use-review-transaction";
import { reviewErrorMessage } from "../lib/error-message";
import type { Transaction } from "../lib/transactions";

interface RemoveDialogProps {
  transaction: Transaction;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRemoved: () => void;
}

export function RemoveDialog({ transaction, open, onOpenChange, onRemoved }: RemoveDialogProps) {
  const remove = useRemoveTransaction();

  function handleOpenChange(next: boolean) {
    if (!remove.isPending) {
      remove.reset();
      onOpenChange(next);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="gap-6 p-6 sm:max-w-md" showCloseButton={false}>
        <DialogHeader className="gap-1">
          <DialogTitle className="text-xl leading-7 font-semibold tracking-tight">
            Remover este lançamento?
          </DialogTitle>
          <DialogDescription>
            Ele será apagado do app para sempre. Não dá para desfazer.
          </DialogDescription>
        </DialogHeader>
        {remove.error && (
          <Alert variant="destructive" className="px-4 py-2.5 has-[>svg]:gap-x-3">
            <CircleAlert aria-hidden />
            <AlertTitle>{reviewErrorMessage(remove.error)}</AlertTitle>
          </Alert>
        )}
        <DialogFooter className="-mx-6 -mb-6 px-6 py-4">
          <Button
            variant="outline"
            disabled={remove.isPending}
            onClick={() => handleOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate(transaction.id, { onSuccess: onRemoved })}
          >
            {remove.isPending && <Spinner aria-hidden />}
            Remover
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
