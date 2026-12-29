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
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/global/components/ui/drawer";
import { Spinner } from "@/global/components/ui/spinner";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { useDeleteCommitment } from "../hooks/use-delete-commitment";
import type { Commitment } from "../lib/commitments";
import { commitmentErrorMessage } from "../lib/error-message";

interface DeleteCommitmentDialogProps {
  commitment: Commitment;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}

export function DeleteCommitmentDialog({
  commitment,
  open,
  onOpenChange,
  onDeleted,
}: DeleteCommitmentDialogProps) {
  const isMobile = useIsMobile();
  const remove = useDeleteCommitment();

  function handleOpenChange(next: boolean) {
    if (!remove.isPending) {
      remove.reset();
      onOpenChange(next);
    }
  }

  const title = `Excluir ${commitment.name}?`;
  const titleClassName = "text-xl leading-7 font-semibold tracking-tight wrap-anywhere";
  const description =
    "Sai de todos os meses, inclusive dos anteriores. Para parar só daqui em diante, escolha o último mês.";
  const error = remove.error && (
    <Alert variant="destructive" className="px-4 py-2.5 has-[>svg]:gap-x-3">
      <CircleAlert aria-hidden />
      <AlertTitle>{commitmentErrorMessage(remove.error) ?? remove.error.message}</AlertTitle>
    </Alert>
  );
  const buttons = (
    <>
      <Button variant="outline" disabled={remove.isPending} onClick={() => handleOpenChange(false)}>
        Cancelar
      </Button>
      <Button
        variant="destructive"
        disabled={remove.isPending}
        onClick={() => remove.mutate(commitment.id, { onSuccess: onDeleted })}
      >
        {remove.isPending && <Spinner aria-hidden />}
        Excluir
      </Button>
    </>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange} showSwipeHandle>
        <DrawerContent>
          <DrawerHeader className="gap-1 group-data-[swipe-axis=y]/drawer-popup:text-left">
            <DrawerTitle className={titleClassName}>{title}</DrawerTitle>
            <DrawerDescription>{description}</DrawerDescription>
          </DrawerHeader>
          {error && <div className="p-4">{error}</div>}
          <DrawerFooter className="flex-row border-t bg-muted/50 pt-4 pb-8 *:flex-1">
            {buttons}
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="gap-6 p-6 sm:max-w-md">
        <DialogHeader className="gap-1 pr-8">
          <DialogTitle className={titleClassName}>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {error}
        <DialogFooter className="-mx-6 -mb-6 px-6 py-4">{buttons}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
