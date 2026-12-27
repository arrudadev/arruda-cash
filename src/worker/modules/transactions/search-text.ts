/** What a search compares: lowercase and without accents. */
export function toSearchText(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
