import { ExternalServiceError } from "@worker/platform/http/external-service-error";
import { logFailure } from "@worker/platform/http/log-failure";
import type { Logger } from "@worker/platform/logger/logger";

export type Fetch = (input: URL | Request | string, init?: RequestInit) => Promise<Response>;

const operation = "GET client metadata";

/**
 * Whether a client ID is one of the documents by which Claude says who it is. Nothing else may
 * register, so the server never fetches an address that someone else chose.
 */
export function isClaudeClientDocument(clientId: string) {
  const url = URL.canParse(clientId) ? new URL(clientId) : undefined;
  return (
    url?.origin === "https://claude.ai" &&
    url.pathname.startsWith("/oauth/") &&
    !url.username &&
    !url.password
  );
}

/**
 * Reads those documents. The transport that Better Auth ships for Node pins the address that it
 * resolved, which Workers cannot do. The Worker has no private network to reach, and the host is
 * fixed here.
 */
export function createClaudeClientFetch(fetch: Fetch, logger: Logger): Fetch {
  return async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!isClaudeClientDocument(url)) {
      throw new TypeError("Only the documents of Claude are fetched");
    }

    // The caller answers a `400`, which is not logged, so what fails on the way is told here.
    const response = await fetch(url, {
      method: "GET",
      headers: init?.headers,
      signal: init?.signal ?? null,
      redirect: "manual",
    }).catch((cause) => {
      const error = new ExternalServiceError(
        "claude",
        "unavailable",
        undefined,
        operation,
        undefined,
        { cause },
      );
      logFailure(logger, error);
      throw cause;
    });

    if (!response.ok && response.status !== 304) {
      const kind = response.status >= 500 ? "unavailable" : "rejected";
      logFailure(logger, new ExternalServiceError("claude", kind, response.status, operation));
    }
    return response;
  };
}
