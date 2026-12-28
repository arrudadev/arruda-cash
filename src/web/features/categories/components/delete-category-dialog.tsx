import { CircleAlert } from "lucide-react";
import { useState } from "react";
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
import { plural } from "@/global/lib/plural";
import { useCategories } from "../hooks/use-categories";
import { useDeleteCategory } from "../hooks/use-delete-category";
import type { Category } from "../lib/categories";
import { categoryErrorMessage } from "../lib/error-message";
import { DestinationField } from "./destination-field";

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
  const isMobile = useIsMobile();
  const categories = useCategories();
  const remove = useDeleteCategory();
  const [destination, setDestination] = useState<string | null>(null);

  // The panel keeps what it was opened with, and the category may have got transactions or rules since.
  const { transactionCount, ruleCount } =
    categories.data?.find(({ id }) => id === category.id) ?? category;
  const inUse = transactionCount + ruleCount > 0;
  const others = (categories.data ?? []).filter(({ id }) => id !== category.id);
  // What was chosen may have been deleted since.
  const chosen =
    destination === "none" || others.some(({ id }) => id === destination) ? destination : null;

  function handleOpenChange(next: boolean) {
    if (!remove.isPending) {
      remove.reset();
      setDestination(null);
      onOpenChange(next);
    }
  }

  const title = `Excluir ${category.name}?`;
  const titleClassName = "text-xl leading-7 font-semibold tracking-tight wrap-anywhere";
  const description = inUse
    ? describeUse(transactionCount, ruleCount)
    : "A categoria será apagada para sempre. Não dá para desfazer.";
  const body = (
    <>
      {remove.error && (
        <Alert variant="destructive" className="px-4 py-2.5 has-[>svg]:gap-x-3">
          <CircleAlert aria-hidden />
          <AlertTitle>{categoryErrorMessage(remove.error) ?? remove.error.message}</AlertTitle>
        </Alert>
      )}
      {inUse && (
        <DestinationField categories={others} destination={chosen} onChange={setDestination} />
      )}
      {chosen === "none" && ruleCount > 0 && (
        <p className="text-sm text-warning">
          {ruleCount === 1
            ? "A regra desta categoria será excluída."
            : `As ${ruleCount} regras desta categoria serão excluídas.`}
        </p>
      )}
    </>
  );
  const buttons = (
    <>
      <Button variant="outline" disabled={remove.isPending} onClick={() => handleOpenChange(false)}>
        Cancelar
      </Button>
      <Button
        variant="destructive"
        disabled={remove.isPending || (inUse && !chosen)}
        onClick={() =>
          remove.mutate(
            { id: category.id, ...(inUse && chosen && { moveTo: chosen }) },
            { onSuccess: onDeleted },
          )
        }
      >
        {remove.isPending && <Spinner aria-hidden />}
        {inUse ? "Excluir e mover" : "Excluir"}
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
          <div className="flex min-h-0 flex-col gap-6 overflow-y-auto p-4">{body}</div>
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
        {body}
        <DialogFooter className="-mx-6 -mb-6 px-6 py-4">{buttons}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function describeUse(transactionCount: number, ruleCount: number) {
  const uses = [
    transactionCount && plural(transactionCount, "lançamento", "lançamentos"),
    ruleCount && plural(ruleCount, "regra", "regras"),
  ].filter(Boolean);
  const verb = transactionCount + ruleCount === 1 ? "usa" : "usam";
  return `${uses.join(" e ")} ${verb} esta categoria.`;
}
