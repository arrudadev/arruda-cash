import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/global/components/ui/alert";

interface SaveErrorProps {
  /** Why it failed, when there is something to say besides trying again. */
  message: string | undefined;
}

export function SaveError({ message }: SaveErrorProps) {
  return (
    <Alert
      variant="destructive"
      className="shrink-0 px-4 py-3 has-[>svg]:gap-x-3 *:data-[slot=alert-description]:text-muted-foreground"
    >
      <CircleAlert aria-hidden />
      <AlertTitle>Não foi possível salvar</AlertTitle>
      <AlertDescription>
        {message ?? "O que você digitou continua aqui. Tente de novo."}
      </AlertDescription>
    </Alert>
  );
}
