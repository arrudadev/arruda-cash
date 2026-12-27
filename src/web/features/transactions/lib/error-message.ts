import { ApiError } from "@/global/lib/api-client";

export function reviewErrorMessage(error: Error) {
  return error instanceof ApiError && error.code === "NOT_FOUND"
    ? "Este lançamento não está mais para revisar."
    : error.message;
}
