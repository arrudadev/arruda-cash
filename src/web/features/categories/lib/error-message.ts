import { ApiError } from "@/global/lib/api-client";

const messages: Record<string, string> = {
  CATEGORY_NAME_TAKEN: "Já existe uma categoria com esse nome. Use outro.",
  // The browser requires a name, so only one made of spaces gets this far.
  VALIDATION_ERROR: "Digite um nome para a categoria.",
  NOT_FOUND: "Essa categoria não existe mais. Feche e confira a lista.",
};

export function categoryErrorMessage(error: Error) {
  return error instanceof ApiError ? messages[error.code] : undefined;
}
