import { useState } from "react";
import { SignOutDialog } from "@/features/auth/components/sign-out-dialog";
import { useSession } from "@/features/auth/hooks/use-session";
import { Button } from "@/global/components/ui/button";

export function HomePage() {
  const { data: session } = useSession();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <div className="min-h-svh">
      <header className="flex items-center justify-between border-b px-6 py-4">
        <span className="font-medium">Arruda Cash</span>
        <Button variant="outline" onClick={() => setSigningOut(true)}>
          Sair
        </Button>
      </header>
      <main className="p-6">
        <h1 className="text-2xl font-semibold">Olá, {session?.user.name}</h1>
        <p className="text-muted-foreground">Ainda não há nada por aqui.</p>
      </main>
      <SignOutDialog open={signingOut} onOpenChange={setSigningOut} />
    </div>
  );
}
