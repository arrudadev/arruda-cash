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
import { formatMonth } from "@/global/lib/dates";
import { plural } from "@/global/lib/plural";

interface DeleteBeforeDialogProps {
  month: string;
  count: number;
  open: boolean;
  pending: boolean;
  failed: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteBeforeDialog({
  month,
  count,
  open,
  pending,
  failed,
  onCancel,
  onConfirm,
}: DeleteBeforeDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !pending && onCancel()}>
      <DialogContent className="gap-6 p-6 sm:max-w-md" showCloseButton={false}>
        <DialogHeader className="gap-1">
          <DialogTitle className="text-xl leading-7 font-semibold tracking-tight">
            Apagar {plural(count, "lançamento", "lançamentos")}?
          </DialogTitle>
          <DialogDescription>
            O que é de antes de {formatMonth(month)} será apagado do app para sempre, com as
            categorias e os nomes que você deu. Não dá para desfazer.
          </DialogDescription>
        </DialogHeader>
        {failed && (
          <Alert variant="destructive" className="px-4 py-2.5 has-[>svg]:gap-x-3">
            <CircleAlert aria-hidden />
            <AlertTitle>Não foi possível apagar. Tente de novo.</AlertTitle>
          </Alert>
        )}
        <DialogFooter className="-mx-6 -mb-6 px-6 py-4">
          <Button variant="outline" disabled={pending} onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="destructive" disabled={pending} onClick={onConfirm}>
            {pending && <Spinner aria-hidden />}
            Apagar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
