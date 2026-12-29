import { ApiError } from "@/global/lib/api-client";

export function commitmentErrorMessage(error: Error) {
  return error instanceof ApiError && error.code === "NOT_FOUND"
    ? "Este compromisso não existe mais. Feche e confira a lista."
    : undefined;
}
