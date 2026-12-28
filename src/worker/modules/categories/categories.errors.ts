import { AppError } from "@worker/platform/http/app-error";

export class CategoryNameTakenError extends AppError {
  constructor() {
    super(409, "CATEGORY_NAME_TAKEN", "There is already a category with this name");
  }
}

export class CategoryInUseError extends AppError {
  constructor() {
    super(409, "CATEGORY_IN_USE", "The category is in use");
  }
}
