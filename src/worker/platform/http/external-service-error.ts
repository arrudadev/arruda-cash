export type ExternalFailureKind =
  "unavailable" | "not_found" | "unauthorized" | "rejected" | "invalid_response";

/** It reaches the logs, so it never carries the body of a response, the keys or what was sent. */
export class ExternalServiceError extends Error {
  constructor(
    readonly service: string,
    readonly kind: ExternalFailureKind,
    readonly status: number | undefined,
    readonly operation: string,
    readonly issues?: string[],
    options?: ErrorOptions,
  ) {
    super(`${service} ${operation} failed with ${status ?? "no response"}`, options);
    this.name = "ExternalServiceError";
  }
}
