import { cn } from "cn";
import { AppIcon } from "@/global/components/app-icon";

export function AppBrand({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <AppIcon className="size-6" />
      <span className="text-base font-semibold">Arruda Cash</span>
    </div>
  );
}
