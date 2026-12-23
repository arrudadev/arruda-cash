import { useSession } from "@/features/auth/hooks/use-session";
import { useSignOut } from "@/features/auth/hooks/use-sign-out";
import { Button } from "@/global/components/ui/button";

export function HomePage() {
  const { data: session } = useSession();
  const signOut = useSignOut();

  return (
    <div className="min-h-svh">
      <header className="flex items-center justify-between border-b px-6 py-4">
        <span className="font-medium">Arruda Cash</span>
        <Button variant="outline" onClick={() => signOut.mutate()} disabled={signOut.isPending}>
          Sair
        </Button>
      </header>
      <main className="p-6">
        <h1 className="text-2xl font-semibold">Olá, {session?.user.name}</h1>
        <p className="text-muted-foreground">Ainda não há nada por aqui.</p>
        {signOut.error && (
          <p role="alert" className="text-destructive">
            {signOut.error.message}
          </p>
        )}
      </main>
    </div>
  );
}
