import { CircleAlert } from "lucide-react";
import { Toaster as SonnerToaster } from "@/global/components/ui/sonner";
import { useIsMobile } from "@/global/hooks/use-is-mobile";

// Above the bottom bar, which is 65 px high.
const mobileOffset = { bottom: "calc(65px + 1rem)", left: "1rem", right: "1rem" };

/** Short messages in a corner, shown with `toast` from sonner. */
export function Toaster() {
  const offset = useIsMobile() ? mobileOffset : "1.5rem";

  return (
    <SonnerToaster
      offset={offset}
      mobileOffset={offset}
      icons={{ error: <CircleAlert aria-hidden className="size-4 text-destructive" /> }}
      className="toaster group font-sans! [--width:--spacing(90)]!"
      toastOptions={{ classNames: { toast: "cn-toast gap-3! p-3! pl-4! text-sm!" } }}
    />
  );
}
