import { CircleAlert, LinkIcon } from "lucide-react";
import { Link, useLocation } from "react-router";
import { AppIcon } from "@/global/components/app-icon";
import { EmptyPage } from "@/global/components/empty-page";
import { FullPageSpinner } from "@/global/components/full-page-spinner";
import { LoadError } from "@/global/components/load-error";
import { Alert, AlertDescription, AlertTitle } from "@/global/components/ui/alert";
import { Button, buttonVariants } from "@/global/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/global/components/ui/card";
import { Spinner } from "@/global/components/ui/spinner";
import { useAuthorizationClient } from "../hooks/use-authorization-client";
import { useConsent } from "../hooks/use-consent";
import { useSession } from "../hooks/use-session";
import { readAuthorizationRequest } from "../lib/authorization-request";

const readable = [
  "Gastos, totais e médias",
  "Lançamentos, com a descrição do banco",
  "Compromissos e parcelas",
  "Nomes das categorias e das contas",
];

export function ConsentPage() {
  const { search } = useLocation();
  const request = readAuthorizationRequest(search);

  if (!request) {
    return (
      <main className="flex min-h-svh flex-col p-4 md:p-8">
        <EmptyPage
          icon={LinkIcon}
          heading="h1"
          title="Nenhum pedido de acesso"
          description="Volte ao aplicativo que você quer conectar e comece por lá."
        >
          <Link to="/" className={buttonVariants()}>
            Ir para a Visão geral
          </Link>
        </EmptyPage>
      </main>
    );
  }

  return <ConsentRequest clientId={request.clientId} host={request.host} />;
}

function ConsentRequest({ clientId, host }: { clientId: string; host: string }) {
  const session = useSession();
  const client = useAuthorizationClient(clientId);
  const consent = useConsent();
  // After it succeeds the browser is leaving, and a second answer would be refused.
  const isBusy = consent.isPending || consent.isSuccess;
  const isAnswering = (accept: boolean) => isBusy && consent.variables === accept;

  if (client.isPending) {
    return <FullPageSpinner />;
  }
  if (client.isError) {
    return (
      <main className="flex min-h-svh flex-col p-4 md:p-8">
        <LoadError onRetry={() => client.refetch()} retrying={client.isFetching} />
      </main>
    );
  }

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 p-4">
      <AppIcon className="size-10" />
      <Card className="w-full max-w-sm gap-4 [--card-spacing:--spacing(6)]">
        <CardHeader>
          <CardTitle className="leading-6">
            <h1>Autorizar {client.data.name ?? host}?</h1>
          </CardTitle>
          <CardDescription className="wrap-break-word">
            {host} quer ler os dados de {session.data?.user.email}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {consent.error && (
            <Alert variant="destructive" className="px-4 py-2.5 has-[>svg]:gap-x-3">
              <CircleAlert aria-hidden />
              <AlertTitle>{consent.error.message}</AlertTitle>
              <AlertDescription>Se continuar, volte ao {host} e conecte de novo.</AlertDescription>
            </Alert>
          )}
          <ul className="list-disc space-y-1 pl-5">
            {readable.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            É só leitura: nada pode ser alterado. O que for lido entra na conversa com{" "}
            {client.data.name ?? host}.
          </p>
        </CardContent>
        <CardFooter className="justify-end gap-2">
          <Button
            variant="outline"
            className="max-md:flex-1"
            disabled={isBusy}
            onClick={() => consent.mutate(false)}
          >
            {isAnswering(false) && <Spinner aria-hidden />}
            Cancelar
          </Button>
          <Button className="max-md:flex-1" disabled={isBusy} onClick={() => consent.mutate(true)}>
            {isAnswering(true) && <Spinner aria-hidden />}
            Autorizar
          </Button>
        </CardFooter>
      </Card>
    </main>
  );
}
