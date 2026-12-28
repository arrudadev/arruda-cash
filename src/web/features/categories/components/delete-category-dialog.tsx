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
import { useDeleteCategory } from "../hooks/use-delete-category";
import type { Category } from "../lib/categories";
import { categoryErrorMessage } from "../lib/error-message";

interface DeleteCategoryDialogProps {
  category: Category;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}

export function DeleteCategoryDialog({
  category,
  open,
  onOpenChange,
  onDeleted,
}: DeleteCategoryDialogProps) {
  const remove = useDeleteCategory();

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
          <DialogTitle className="text-xl leading-7 font-semibold tracking-tight wrap-anywhere">
            Excluir {category.name}?
          </DialogTitle>
          <DialogDescription>
            A categoria será apagada para sempre. Não dá para desfazer.
          </DialogDescription>
        </DialogHeader>
        {remove.error && (
          <Alert variant="destructive" className="px-4 py-2.5 has-[>svg]:gap-x-3">
            <CircleAlert aria-hidden />
            <AlertTitle>{categoryErrorMessage(remove.error) ?? remove.error.message}</AlertTitle>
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
            onClick={() => remove.mutate(category.id, { onSuccess: onDeleted })}
          >
            {remove.isPending && <Spinner aria-hidden />}
            Excluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
