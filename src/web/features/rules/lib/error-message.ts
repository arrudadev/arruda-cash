import { ApiError } from "@/global/lib/api-client";

const messages: Record<string, string> = {
  RULE_TEXT_TAKEN: "Já existe uma regra com esse texto. Use outro.",
  RULE_TEXT_MISMATCH: "Este lançamento não tem essas palavras. Use parte da descrição do banco.",
  NOT_FOUND: "Essa regra ou categoria não existe mais. Feche e confira a lista.",
};

export function ruleErrorMessage(error: Error) {
  return error instanceof ApiError ? messages[error.code] : undefined;
}
