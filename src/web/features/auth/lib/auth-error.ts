interface AuthErrorResponse {
  status: number;
  code?: string | undefined;
  /** How the OAuth endpoints name a failure. */
  error?: string | undefined;
}

export class AuthError extends Error {
  constructor({ status, code, error }: AuthErrorResponse) {
    super(describe(status, code ?? error));
    this.name = "AuthError";
  }
}

function describe(status: number, code?: string) {
  if (status === 0) {
    return "Sem conexão com o servidor. Verifique sua internet e tente novamente.";
  }
  if (code === "INVALID_EMAIL_OR_PASSWORD") {
    return "E-mail ou senha incorretos.";
  }
  // The authorization request in the address is signed for a few minutes only.
  if (code === "invalid_signature") {
    return "O pedido de acesso expirou. Volte ao aplicativo e conecte de novo.";
  }
  if (status === 429) {
    return "Muitas tentativas. Aguarde alguns segundos e tente novamente.";
  }
  return "Não foi possível concluir a operação. Tente novamente.";
}
