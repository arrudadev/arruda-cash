import { AppError } from "@worker/platform/http/app-error";

/** Also the answer to who does not own the credentials, so that it does not tell that someone does. */
export class PluggyNotConfiguredError extends AppError {
  constructor() {
    super(409, "PLUGGY_NOT_CONFIGURED", "Pluggy is not configured");
  }
}

export class PluggyUnavailableError extends AppError {
  constructor(cause: Error) {
    super(502, "PLUGGY_UNAVAILABLE", "Pluggy did not answer", { cause });
  }
}
