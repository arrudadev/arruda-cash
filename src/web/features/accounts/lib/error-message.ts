import { ApiError } from "@/global/lib/api-client";

const messages: Record<string, string> = {
  PLUGGY_NOT_CONFIGURED: "A conexão com a Pluggy não está configurada.",
  PLUGGY_UNAVAILABLE: "A Pluggy não respondeu. Tente de novo em alguns minutos.",
  BANK_ITEM_NOT_FOUND: "Não encontramos essa conexão. Confira o ID no Meu Pluggy.",
  BANK_ITEM_EXPIRED: "A autorização dessa conexão venceu. Renove no Meu Pluggy e tente de novo.",
  BANK_ALREADY_ADDED: "Essa conexão já está cadastrada.",
  BANK_LIMIT_REACHED: "O limite é de 20 bancos ativos. Desative um para continuar.",
};

/** The text of an error code of this feature, or `undefined` for any other failure. */
export function codeMessage(error: Error) {
  return error instanceof ApiError ? messages[error.code] : undefined;
}
