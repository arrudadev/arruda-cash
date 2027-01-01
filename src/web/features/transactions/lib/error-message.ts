import { ApiError } from "@/global/lib/api-client";

export function correctionErrorMessage(error: Error) {
  return error instanceof ApiError && error.code === "NOT_FOUND"
    ? "Este lançamento ou a categoria não existe mais. Feche e confira a lista."
    : undefined;
}

export function changeErrorMessage(error: Error) {
  return error instanceof ApiError && error.code === "NOT_FOUND"
    ? "Este lançamento não existe mais, ou o banco deixou de mostrá-lo. Feche e confira a lista."
    : undefined;
}

export function reviewErrorMessage(error: Error) {
  return error instanceof ApiError && error.code === "NOT_FOUND"
    ? "O banco voltou a mostrar este lançamento, ou ele já foi mantido ou removido."
    : error.message;
}
