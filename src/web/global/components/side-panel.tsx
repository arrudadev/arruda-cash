import { XIcon } from "lucide-react";
import type { ComponentProps, FormEvent, ReactNode, RefObject } from "react";
import { Button } from "@/global/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/global/components/ui/drawer";
import { useIsMobile } from "@/global/hooks/use-is-mobile";

interface SidePanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  onSubmit: (fields: FormData) => void;
  initialFocus?: RefObject<HTMLElement | null>;
  /** Where the focus goes on closing, when what opened the panel may be gone by then. */
  finalFocus?: ComponentProps<typeof DrawerContent>["finalFocus"];
  children: ReactNode;
  /** One of the buttons should submit. */
  footer: ReactNode;
  /** A panel that opens over this one. Outside of the form, or submitting it would submit this one too. */
  overlay?: ReactNode;
}

export function SidePanel({
  open,
  onOpenChange,
  title,
  description,
  onSubmit,
  initialFocus,
  finalFocus,
  children,
  footer,
  overlay,
}: SidePanelProps) {
  const isMobile = useIsMobile();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(new FormData(event.currentTarget));
  }

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      swipeDirection={isMobile ? "down" : "right"}
      showSwipeHandle={isMobile}
    >
      <DrawerContent
        {...(initialFocus && { initialFocus })}
        {...(finalFocus && { finalFocus })}
        className="data-[swipe-direction=right]:rounded-none data-[swipe-axis=x]:sm:[--drawer-content-width:--spacing(110)]"
      >
        {/* Posting keeps the fields out of the address, were the form ever sent by the browser. */}
        <form method="post" onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DrawerHeader className="flex-row items-start gap-4 group-data-[swipe-axis=y]/drawer-popup:text-left md:gap-4 md:px-6 md:pt-6">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <DrawerTitle className="text-xl leading-7 font-semibold tracking-tight wrap-break-word">
                {title}
              </DrawerTitle>
              {description && <DrawerDescription>{description}</DrawerDescription>}
            </div>
            {!isMobile && (
              <DrawerClose render={<Button variant="ghost" size="icon" className="md:size-8" />}>
                <XIcon aria-hidden />
                <span className="sr-only">Fechar</span>
              </DrawerClose>
            )}
          </DrawerHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4 md:p-6">
            {children}
          </div>
          <DrawerFooter className="flex-row border-t bg-muted/50 pt-4 pb-8 *:flex-1 md:justify-end md:px-6 md:py-4 md:*:flex-none">
            {footer}
          </DrawerFooter>
        </form>
        {overlay}
      </DrawerContent>
    </Drawer>
  );
}
