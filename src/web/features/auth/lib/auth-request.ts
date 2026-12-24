import { AuthError } from "./auth-error";

interface AuthResponse {
  error: ConstructorParameters<typeof AuthError>[0] | null;
}

/** Runs a call of the auth client. It throws `AuthError`, with a message ready to be shown. */
export async function authRequest<T extends AuthResponse>(request: () => Promise<T>) {
  // The client rejects, instead of returning an error, when the request gets no response.
  const response = await request().catch(() => {
    throw new AuthError({ status: 0 });
  });
  if (response.error) {
    throw new AuthError(response.error);
  }
  return response;
}
