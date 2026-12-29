/** Without accents or case, to compare what was typed with what is shown. */
export function normalizeText(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
