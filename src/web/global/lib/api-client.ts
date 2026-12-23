interface ErrorBody {
  error?: {
    code?: string;
    issues?: ApiIssue[];
  };
}

export interface ApiIssue {
  path: string;
  message: string;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

/** A failed API call. `message` is ready to be shown; use `code` to handle specific cases. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly issues: ApiIssue[] = [],
  ) {
    super(describe(status));
    this.name = "ApiError";
  }
}

export async function apiRequest<T>(
  path: `/api/${string}`,
  { method = "GET", body, signal }: RequestOptions = {},
): Promise<T> {
  const response = await send(path, {
    method,
    ...(signal && { signal }),
    ...(body !== undefined && {
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    }),
  });

  if (!response.ok) {
    const { error }: ErrorBody = await response.json().catch(() => ({}));
    throw new ApiError(response.status, error?.code ?? "UNKNOWN", error?.issues);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

async function send(path: string, init: RequestInit) {
  try {
    return await fetch(path, init);
  } catch (error) {
    if (init.signal?.aborted) {
      throw error;
    }
    throw new ApiError(0, "NETWORK_ERROR");
  }
}

function describe(status: number) {
  switch (status) {
    case 0:
      return "Sem conexão com o servidor. Verifique sua internet e tente novamente.";
    case 400:
      return "Confira os dados informados e tente novamente.";
    case 401:
      return "Sua sessão expirou. Entre novamente.";
    case 404:
      return "Não encontramos o que você procura.";
    case 409:
      return "Essa informação já existe ou foi alterada. Atualize a página e tente novamente.";
    default:
      return "Não foi possível concluir a operação. Tente novamente.";
  }
}
