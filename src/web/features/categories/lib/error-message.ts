import { ApiError } from "@/global/lib/api-client";

const messages: Record<string, string> = {
  DESTINATION_NOT_FOUND: "A categoria de destino não existe mais. Escolha outra.",
  CATEGORY_IN_USE: "Esta categoria passou a ser usada. Escolha para onde mover o que a usa.",
  CATEGORY_NAME_TAKEN: "Já existe uma categoria com esse nome. Use outro.",
  NOT_FOUND: "Essa categoria não existe mais. Feche e confira a lista.",
};

export function categoryErrorMessage(error: Error) {
  if (!(error instanceof ApiError)) {
    return undefined;
  }
  // The browser requires a name, so only one made of spaces gets as far as being refused.
  if (error.issues.some(({ path }) => path === "name")) {
    return "Digite um nome para a categoria.";
  }
  return messages[error.code];
}
