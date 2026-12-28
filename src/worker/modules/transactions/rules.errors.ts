import { AppError } from "@worker/platform/http/app-error";

export class RuleTextTakenError extends AppError {
  constructor() {
    super(409, "RULE_TEXT_TAKEN", "There is already a rule with this text");
  }
}

export class RuleTextMismatchError extends AppError {
  constructor() {
    super(400, "RULE_TEXT_MISMATCH", "The transaction does not have the words of this text");
  }
}
