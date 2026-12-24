import { CircleAlert, RotateCw } from "lucide-react";
import { EmptyPage } from "@/global/components/empty-page";
import { Button } from "@/global/components/ui/button";

interface LoadErrorProps {
  onRetry: () => void;
  retrying: boolean;
}

/** What a page shows, below its title, when its data could not be loaded. */
export function LoadError({ onRetry, retrying }: LoadErrorProps) {
  return (
    <EmptyPage
      icon={CircleAlert}
      title="Não foi possível carregar"
      description="Confira sua conexão e tente de novo. Seus dados continuam salvos."
    >
      <Button variant="outline" onClick={onRetry} disabled={retrying}>
        <RotateCw aria-hidden />
        Tentar de novo
      </Button>
    </EmptyPage>
  );
}
