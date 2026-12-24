interface AuthErrorResponse {
  status: number;
  code?: string | undefined;
}

export class AuthError extends Error {
  constructor({ status, code }: AuthErrorResponse) {
    super(describe(status, code));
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
  if (status === 429) {
    return "Muitas tentativas. Aguarde alguns segundos e tente novamente.";
  }
  return "Não foi possível concluir a operação. Tente novamente.";
}
