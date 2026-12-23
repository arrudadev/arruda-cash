import { Navigate, Outlet, useLocation } from "react-router";
import { FullPageSpinner } from "@/global/components/full-page-spinner";
import { Button } from "@/global/components/ui/button";
import { useSession } from "../hooks/use-session";

export function RequireAuth() {
  const session = useSession();
  const location = useLocation();

  if (session.isPending) {
    return <FullPageSpinner />;
  }
  if (session.data) {
    return <Outlet />;
  }
  if (session.isError) {
    return (
      <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
        <p>Não foi possível verificar sua sessão.</p>
        <Button variant="outline" onClick={() => session.refetch()} disabled={session.isFetching}>
          Tentar novamente
        </Button>
      </main>
    );
  }
  return <Navigate to="/login" replace state={{ from: location }} />;
}
