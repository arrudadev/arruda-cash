import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/global/components/ui/alert";
import { codeMessage } from "../lib/error-message";

/** Why the form of a panel was not saved. What was typed stays in it. */
export function SaveError({ error }: { error: Error }) {
  return (
    <Alert
      variant="destructive"
      className="shrink-0 px-4 py-3 has-[>svg]:gap-x-3 *:data-[slot=alert-description]:text-muted-foreground"
    >
      <CircleAlert aria-hidden />
      <AlertTitle>Não foi possível salvar</AlertTitle>
      <AlertDescription>
        {codeMessage(error) ?? "O que você digitou continua aqui. Tente de novo."}
      </AlertDescription>
    </Alert>
  );
}
