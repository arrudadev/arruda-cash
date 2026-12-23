import { Navigate, useLocation } from "react-router";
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

export function LoginPage() {
  const session = useSession();
  const location = useLocation();

  if (session.isPending) {
    return <FullPageSpinner />;
  }
  if (session.data) {
    return <Navigate to={location.state?.from ?? "/"} replace />;
  }

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1>Arruda Cash</h1>
          </CardTitle>
          <CardDescription>Entre com seu e-mail e senha.</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm />
        </CardContent>
      </Card>
    </main>
  );
}
