import { RefreshCw } from "lucide-react";
import { Button } from "@/global/components/ui/button";
import { Spinner } from "@/global/components/ui/spinner";

interface SyncButtonProps {
  onClick: () => void;
  pending: boolean;
  /** Without it, only the icon is shown. */
  label?: string | undefined;
  className?: string;
}

export function SyncButton({ onClick, pending, label, className }: SyncButtonProps) {
  return (
    <Button
      variant={label ? "default" : "outline"}
      size={label ? "default" : "icon"}
      aria-label={label ? undefined : "Sincronizar"}
      className={className}
      disabled={pending}
      onClick={onClick}
    >
      {pending ? <Spinner aria-hidden /> : <RefreshCw aria-hidden />}
      {label}
    </Button>
  );
}
