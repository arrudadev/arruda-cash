import {
  type ExternalFailureKind,
  ExternalServiceError,
} from "@worker/platform/http/external-service-error";
import { z } from "zod";

const defaultBaseUrl = "https://api.pluggy.ai";
const timeoutMs = 10_000;
const retryPauseMs = 500;
// A synchronization of 20 banks makes 41 calls, and Workers Free allows 50 subrequests per request.
const retriesPerSession = 3;
const passingStatuses = new Set([500, 502, 503, 504]);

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

export interface PluggyTransaction {
  id: string;
  /** The direction of the money. The sign of `amount` does not tell it, because cards invert it. */
  type: "DEBIT" | "CREDIT";
  description: string;
  date: Date;
  /** In the currency of the account. */
  amount: number;
  operationType: string | null;
  installment: { number: number; total: number; purchaseDate: Date | null } | null;
}

export interface PluggyTransactionPage {
  transactions: PluggyTransaction[];
  /** The `after` of the next page, or `null` on the last one. */
  next: string | null;
}

export interface PluggySession {
  getItem(itemId: string): Promise<PluggyItem>;
  listAccounts(itemId: string): Promise<PluggyAccount[]>;
  /** `dateFrom` is a day, as `2026-12-31`. A page has up to 500 transactions. */
  listTransactions(
    accountId: string,
    options: { dateFrom: string; after: string | null },
  ): Promise<PluggyTransactionPage>;
}

export class PluggyError extends ExternalServiceError {
  constructor(
    kind: ExternalFailureKind,
    status: number | undefined,
    operation: string,
    issues?: string[],
    options?: ErrorOptions,
  ) {
    super("pluggy", kind, status, operation, issues, options);
    this.name = "PluggyError";
  }
}

// A key that cannot go in a header would be quoted by the error of `fetch`, which reaches the logs.
const authSchema = z.object({ apiKey: z.string().regex(/^[\x21-\x7e]+$/) });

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

const instantSchema = z.string().pipe(z.coerce.date());

const transactionsSchema = z.object({
  results: z.array(
    z.object({
      id: z.string().min(1),
      type: z.enum(["DEBIT", "CREDIT"]),
      description: z.string(),
      date: instantSchema,
      amount: z.number(),
      amountInAccountCurrency: z.number().nullish(),
      operationType: z.string().nullish(),
      creditCardMetadata: z
        .object({
          installmentNumber: z.number().nullish(),
          totalInstallments: z.number().nullish(),
          purchaseDate: instantSchema.nullish(),
        })
        .nullish(),
    }),
  ),
  next: z
    .string()
    .nullable()
    .transform((query, context) => {
      if (query === null) {
        return null;
      }
      // The cursor may come unencoded, and then a plus sign would be read as a space.
      const after = new URLSearchParams(query.replaceAll("+", "%2B")).get("after");
      if (!after) {
        context.addIssue({ code: "custom" });
        return z.NEVER;
      }
      return after;
    }),
});

type ReceivedCardMetadata = z.infer<
  typeof transactionsSchema
>["results"][number]["creditCardMetadata"];

interface PluggyClientOptions {
  clientId: string;
  clientSecret: string;
  fetch: (input: string, init: RequestInit) => Promise<Response>;
  baseUrl?: string;
  retryPauseMs?: number;
}

export class PluggyClient {
  constructor(private readonly options: PluggyClientOptions) {}

  async connect(): Promise<PluggySession> {
    const { clientId, clientSecret } = this.options;
    const retries = { left: retriesPerSession };
    const { apiKey } = await this.request(retries, "POST /auth", "/auth", authSchema, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clientId, clientSecret }),
    });
    const authenticated = { headers: { "X-API-KEY": apiKey } };

    return {
      getItem: async (itemId) => {
        const item = await this.request(
          retries,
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
          retries,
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

      listTransactions: async (accountId, { dateFrom, after }) => {
        const query = new URLSearchParams({ accountId, dateFrom, ...(after && { after }) });
        // The same cursor again would be the same page again, without an end.
        const pageSchema = transactionsSchema.refine(({ next }) => !next || next !== after, {
          path: ["next"],
        });
        const { results, next } = await this.request(
          retries,
          "GET /v2/transactions",
          `/v2/transactions?${query}`,
          pageSchema,
          authenticated,
        );
        return {
          transactions: results.map((transaction) => ({
            id: transaction.id,
            type: transaction.type,
            description: transaction.description,
            date: transaction.date,
            amount: transaction.amountInAccountCurrency ?? transaction.amount,
            operationType: transaction.operationType ?? null,
            installment: installmentOf(transaction.creditCardMetadata),
          })),
          next,
        };
      },
    };
  }

  private async request<T>(
    retries: { left: number },
    operation: string,
    path: string,
    schema: z.ZodType<T>,
    init: RequestInit,
  ) {
    const { response, signal, rejection } = await this.send(retries, path, init);
    if (!response) {
      // It may be a mistake of ours or a limit of Workers, which only the rejection tells.
      throw new PluggyError("unavailable", undefined, operation, undefined, { cause: rejection });
    }

    if (!response.ok) {
      // Workers allows few open connections, and an unread body keeps one busy.
      await response.body?.cancel();
      throw new PluggyError(errorKind(response.status), response.status, operation);
    }

    const body = await response.json().catch(() => undefined);
    // The time may also run out while the body is being read.
    if (signal.aborted) {
      throw new PluggyError("unavailable", response.status, operation);
    }
    // The parsing errors quote what was received, so only where and how it did not match is kept.
    const result = schema.safeParse(body);
    if (!result.success) {
      const issues = result.error.issues.map(
        ({ path, code }) => `${path.join(".") || "body"}: ${code}`,
      );
      throw new PluggyError("invalid_response", response.status, operation, issues.slice(0, 5));
    }
    return result.data;
  }

  // Every call only reads or authenticates, so one that failed for a moment can be made again.
  private async send(retries: { left: number }, path: string, init: RequestInit) {
    const { fetch, baseUrl = defaultBaseUrl, retryPauseMs: pause = retryPauseMs } = this.options;
    const attempt = async () => {
      const signal = AbortSignal.timeout(timeoutMs);
      try {
        const response = await fetch(`${baseUrl}${path}`, { ...init, signal });
        return { response, signal, rejection: undefined };
      } catch (rejection) {
        return { response: undefined, signal, rejection };
      }
    };

    const first = await attempt();
    if (!isPassing(first) || retries.left === 0) {
      return first;
    }
    retries.left -= 1;
    await first.response?.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, pause));
    return attempt();
  }
}

/** A call that ran out of time is not made again, or the person would wait twice as long. */
function isPassing({ response, signal }: { response: Response | undefined; signal: AbortSignal }) {
  return response ? passingStatuses.has(response.status) : !signal.aborted;
}

function errorKind(status: number): ExternalFailureKind {
  if (status === 404) {
    return "not_found";
  }
  if (status === 401 || status === 403) {
    return "unauthorized";
  }
  // A timeout or too many requests is about the moment, not about what was sent.
  const rejected = status >= 400 && status < 500 && status !== 408 && status !== 429;
  return rejected ? "rejected" : "unavailable";
}

function accountType(type: string, subtype: string | null | undefined): PluggyAccountType {
  if (type === "CREDIT") {
    return "credit_card";
  }
  return subtype === "SAVINGS_ACCOUNT" ? "savings" : "checking";
}

function installmentOf(metadata: ReceivedCardMetadata) {
  const { installmentNumber: number, totalInstallments: total, purchaseDate } = metadata ?? {};
  return number && total ? { number, total, purchaseDate: purchaseDate ?? null } : null;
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
