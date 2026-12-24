import { CircleAlert, XIcon } from "lucide-react";
import { Alert, AlertTitle } from "@/global/components/ui/alert";
import { Button } from "@/global/components/ui/button";
import {
  Dialog,
  DialogClose,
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
import { useSignOut } from "../hooks/use-sign-out";

const title = "Sair do Arruda Cash?";
const description = "Para voltar, você vai precisar do e-mail e da senha.";

interface SignOutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SignOutDialog({ open, onOpenChange }: SignOutDialogProps) {
  const isMobile = useIsMobile();
  const signOut = useSignOut();

  function handleOpenChange(nextOpen: boolean) {
    if (signOut.isPending) {
      return;
    }
    if (!nextOpen) {
      signOut.reset();
    }
    onOpenChange(nextOpen);
  }

  const error = signOut.error && (
    <Alert variant="destructive" className="px-4 py-2.5 has-[>svg]:gap-x-3">
      <CircleAlert aria-hidden />
      <AlertTitle>{signOut.error.message}</AlertTitle>
    </Alert>
  );

  const actions = (
    <>
      <Button
        variant="outline"
        className="max-md:flex-1"
        disabled={signOut.isPending}
        onClick={() => handleOpenChange(false)}
      >
        Cancelar
      </Button>
      <Button
        className="max-md:flex-1"
        disabled={signOut.isPending}
        onClick={() => signOut.mutate()}
      >
        {signOut.isPending && <Spinner aria-hidden />}
        Sair
      </Button>
    </>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange} showSwipeHandle>
        <DrawerContent>
          <DrawerHeader className="gap-1 group-data-[swipe-axis=y]/drawer-popup:text-left">
            <DrawerTitle className="text-xl font-semibold tracking-tight">{title}</DrawerTitle>
            <DrawerDescription>{description}</DrawerDescription>
          </DrawerHeader>
          {error && <div className="px-4 pt-4">{error}</div>}
          <DrawerFooter className="mt-4 flex-row border-t bg-muted/50 pt-4 pb-8">
            {actions}
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="gap-6 p-6 sm:max-w-xl" showCloseButton={false}>
        <div className="flex items-start gap-4">
          <DialogHeader className="flex-1 gap-1">
            <DialogTitle className="text-xl leading-7 font-semibold tracking-tight">
              {title}
            </DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <DialogClose
            disabled={signOut.isPending}
            render={<Button variant="ghost" size="icon" className="md:size-8" />}
          >
            <XIcon aria-hidden />
            <span className="sr-only">Fechar</span>
          </DialogClose>
        </div>
        {error}
        <DialogFooter className="-mx-6 -mb-6 px-6 py-4">{actions}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
