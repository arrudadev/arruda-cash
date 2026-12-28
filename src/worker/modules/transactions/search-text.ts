export function toSearchText(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Only the words, one space apart, so that rules compare them whatever the accents and punctuation. */
export function toMatchText(text: string) {
  return toSearchText(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
