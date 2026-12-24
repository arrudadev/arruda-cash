/**
 * Why a call to an outside service failed:
 * - `unavailable`: it did not answer, or answered that it cannot right now.
 * - `not_found`: it does not know what was asked for.
 * - `unauthorized`: it did not accept our credentials.
 * - `rejected`: it did not accept the request we built.
 * - `invalid_response`: it answered something we do not understand.
 */
export type ExternalFailureKind =
  "unavailable" | "not_found" | "unauthorized" | "rejected" | "invalid_response";

/** It reaches the logs, so it never carries the body of a response, the keys or what was sent. */
export class ExternalServiceError extends Error {
  constructor(
    readonly service: string,
    readonly kind: ExternalFailureKind,
    readonly status: number | undefined,
    readonly operation: string,
    /** The fields of the response that did not match, without their values. */
    readonly issues?: string[],
    options?: ErrorOptions,
  ) {
    super(`${service} ${operation} failed with ${status ?? "no response"}`, options);
    this.name = "ExternalServiceError";
  }
}
