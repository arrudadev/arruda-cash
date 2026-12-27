import { RefreshCw } from "lucide-react";
import { Button } from "@/global/components/ui/button";
import { Spinner } from "@/global/components/ui/spinner";
import { useStartSync } from "../hooks/use-start-sync";
import { useSync } from "../hooks/use-sync";

interface SyncButtonProps {
  /** Without one, the button is only an icon. */
  label?: string | undefined;
  className?: string;
}

export function SyncButton({ label, className }: SyncButtonProps) {
  const sync = useSync();
  const start = useStartSync();
  const pending = start.isPending || sync.data?.state === "running";

  return (
    <Button
      variant={label ? "default" : "outline"}
      size={label ? "default" : "icon"}
      aria-label={label ? undefined : "Sincronizar"}
      className={className}
      disabled={pending}
      onClick={() => start.mutate()}
    >
      {pending ? <Spinner aria-hidden /> : <RefreshCw aria-hidden />}
      {label}
    </Button>
  );
}
