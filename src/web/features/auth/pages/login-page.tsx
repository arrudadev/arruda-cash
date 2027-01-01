import { Navigate, useLocation } from "react-router";
import { AppIcon } from "@/global/components/app-icon";
import { FullPageSpinner } from "@/global/components/full-page-spinner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/global/components/ui/card";
import { LoginForm } from "../components/login-form";
import { useSession } from "../hooks/use-session";
import { readAuthorizationRequest } from "../lib/authorization-request";

export function LoginPage() {
  const session = useSession();
  const location = useLocation();

  // An application waiting for access takes the browser away after the sign-in, even of who is already
  // signed in, so the form stays.
  const isAuthorizing = readAuthorizationRequest(location.search) !== null;

  if (session.isPending) {
    return <FullPageSpinner />;
  }
  if (session.data && !isAuthorizing) {
    return <Navigate to={location.state?.from ?? "/"} replace />;
  }

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 p-4">
      <AppIcon className="size-10" />
      <Card className="w-full max-w-sm gap-4 [--card-spacing:--spacing(6)]">
        <CardHeader>
          <CardTitle className="leading-6">
            <h1>Arruda Cash</h1>
          </CardTitle>
          <CardDescription>
            {isAuthorizing
              ? "Entre para autorizar o acesso aos seus dados."
              : "Entre com seu e-mail e senha."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm />
        </CardContent>
      </Card>
    </main>
  );
}
