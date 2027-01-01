import { CircleAlert } from "lucide-react";
import type { FormEvent } from "react";
import { Alert, AlertTitle } from "@/global/components/ui/alert";
import { Button } from "@/global/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/global/components/ui/field";
import { Input } from "@/global/components/ui/input";
import { Spinner } from "@/global/components/ui/spinner";
import { useSignIn } from "../hooks/use-sign-in";

export function LoginForm() {
  const signIn = useSignIn();
  // With an authorization request, the page stays while the browser leaves it.
  const isBusy = signIn.isPending || signIn.isSuccess;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    signIn.mutate({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      <FieldGroup>
        {signIn.error && (
          <Alert variant="destructive" className="px-4 py-2.5 has-[>svg]:gap-x-3">
            <CircleAlert aria-hidden />
            <AlertTitle>{signIn.error.message}</AlertTitle>
          </Alert>
        )}
        <Field>
          <FieldLabel htmlFor="email">E-mail</FieldLabel>
          <Input id="email" name="email" type="email" autoComplete="username" required />
        </Field>
        <Field>
          <FieldLabel htmlFor="password">Senha</FieldLabel>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>
        <Button type="submit" disabled={isBusy}>
          {isBusy && <Spinner aria-hidden />}
          Entrar
        </Button>
      </FieldGroup>
    </form>
  );
}
