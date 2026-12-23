import { Button } from "@/global/components/ui/button";

export function ErrorPage() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">Algo deu errado</h1>
      <p className="text-muted-foreground">
        Não foi possível mostrar esta página. Recarregue para tentar novamente.
      </p>
      <Button onClick={() => window.location.reload()}>Recarregar</Button>
    </main>
  );
}
