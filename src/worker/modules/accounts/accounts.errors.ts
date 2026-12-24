import { AppError } from "@worker/platform/http/app-error";

export class BankItemNotFoundError extends AppError {
  constructor() {
    super(422, "BANK_ITEM_NOT_FOUND", "Pluggy has no connection with this ID");
  }
}

export class BankItemExpiredError extends AppError {
  constructor() {
    super(422, "BANK_ITEM_EXPIRED", "The authorization of this connection has expired");
  }
}

export class BankAlreadyAddedError extends AppError {
  constructor() {
    super(409, "BANK_ALREADY_ADDED", "This connection was already added");
  }
}

export class BankLimitReachedError extends AppError {
  constructor() {
    super(409, "BANK_LIMIT_REACHED", "The limit of active banks was reached");
  }
}
