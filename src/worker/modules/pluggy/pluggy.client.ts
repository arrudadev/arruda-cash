import { z } from "zod";

const defaultBaseUrl = "https://api.pluggy.ai";
const timeoutMs = 10_000;

export type PluggyAccountType = "checking" | "savings" | "credit_card";

export interface PluggyItem {
  /** `expired` means the person has to renew the authorization; its lists come back empty. */
  state: "ok" | "expired";
}

export interface PluggyAccount {
  id: string;
  type: PluggyAccountType;
  name: string;
  lastDigits: string | null;
}

export interface PluggySession {
  getItem(itemId: string): Promise<PluggyItem>;
  listAccounts(itemId: string): Promise<PluggyAccount[]>;
}

export type PluggyErrorKind = "not_found" | "unauthorized" | "unavailable";

/** It reaches the logs, so it never carries the body of a response, the keys or what was sent. */
export class PluggyError extends Error {
  constructor(
    readonly kind: PluggyErrorKind,
    readonly status: number | undefined,
    operation: string,
  ) {
    super(`Pluggy ${operation} failed with ${status ?? "no response"}`);
    this.name = "PluggyError";
  }
}

const authSchema = z.object({ apiKey: z.string().min(1) });

const itemSchema = z.object({
  status: z.string(),
  consentExpiresAt: z.coerce.date().nullish(),
});

const accountsSchema = z.object({
  results: z.array(
    z.object({
      id: z.string().min(1),
      type: z.string(),
      subtype: z.string().nullish(),
      name: z.string(),
      number: z.string().nullish(),
    }),
  ),
});

interface PluggyClientOptions {
  clientId: string;
  clientSecret: string;
  fetch: (input: string, init: RequestInit) => Promise<Response>;
  baseUrl?: string;
}

export class PluggyClient {
  constructor(private readonly options: PluggyClientOptions) {}

  async connect(): Promise<PluggySession> {
    const { clientId, clientSecret } = this.options;
    const { apiKey } = await this.request("POST /auth", "/auth", authSchema, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clientId, clientSecret }),
    });
    const authenticated = { headers: { "X-API-KEY": apiKey } };

    return {
      getItem: async (itemId) => {
        const item = await this.request(
          "GET /items",
          `/items/${encodeURIComponent(itemId)}`,
          itemSchema,
          authenticated,
        );
        const consentExpired = !!item.consentExpiresAt && item.consentExpiresAt <= new Date();
        return { state: item.status === "LOGIN_ERROR" || consentExpired ? "expired" : "ok" };
      },

      listAccounts: async (itemId) => {
        const { results } = await this.request(
          "GET /accounts",
          `/accounts?itemId=${encodeURIComponent(itemId)}`,
          accountsSchema,
          authenticated,
        );
        return results.map(({ id, type, subtype, name, number }) => ({
          id,
          type: accountType(type, subtype),
          name,
          lastDigits: lastDigits(number),
        }));
      },
    };
  }

  private async request<T>(
    operation: string,
    path: string,
    schema: z.ZodType<T>,
    init: RequestInit,
  ) {
    const { fetch, baseUrl = defaultBaseUrl } = this.options;

    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    }).catch(() => {
      throw new PluggyError("unavailable", undefined, operation);
    });

    if (!response.ok) {
      // Workers allows few open connections, and an unread body keeps one busy.
      await response.body?.cancel();
      throw new PluggyError(errorKind(response.status), response.status, operation);
    }

    // The parsing errors quote what was received, so they are not kept as the cause.
    const result = schema.safeParse(await response.json().catch(() => undefined));
    if (!result.success) {
      throw new PluggyError("unavailable", response.status, operation);
    }
    return result.data;
  }
}

function errorKind(status: number): PluggyErrorKind {
  if (status === 404) {
    return "not_found";
  }
  return status === 401 || status === 403 ? "unauthorized" : "unavailable";
}

function accountType(type: string, subtype: string | null | undefined): PluggyAccountType {
  if (type === "CREDIT") {
    return "credit_card";
  }
  return subtype === "SAVINGS_ACCOUNT" ? "savings" : "checking";
}

// A bank account may come as `12345-6`, with a variation after it (`12345-6/500`) or with the branch
// before it (`0001/12345-6`). A card comes with its last digits only.
function lastDigits(number: string | null | undefined) {
  const parts = (number ?? "").split("/");
  const digitsOf = (part: string) => part.replace(/\D/g, "");
  const account =
    parts.find((part) => part.includes("-")) ??
    parts.reduce((longest, part) =>
      digitsOf(part).length > digitsOf(longest).length ? part : longest,
    );

  return digitsOf(account).slice(-4) || null;
}
