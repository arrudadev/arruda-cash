import { ApiError } from "@/global/lib/api-client";

export function correctionErrorMessage(error: Error) {
  return error instanceof ApiError && error.code === "NOT_FOUND"
    ? "Este lançamento ou a categoria não existe mais. Feche e confira a lista."
    : undefined;
}

export function changeErrorMessage(error: Error) {
  return error instanceof ApiError && error.code === "NOT_FOUND"
    ? "Este lançamento não existe mais ou está para revisar. Feche e confira a lista."
    : undefined;
}

export function reviewErrorMessage(error: Error) {
  return error instanceof ApiError && error.code === "NOT_FOUND"
    ? "Este lançamento não está mais para revisar."
    : error.message;
}
