// The dot separates the thousands, so it is only accepted before groups of three digits.
const amount = /^([1-9]\d{0,2}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

const amountText = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2 });

/** The cents of an amount typed in reais, such as `1.234,56`. `undefined` unless it is more than zero. */
export function parseAmount(text: string) {
  const [, reais, decimals = ""] = amount.exec(text.trim()) ?? [];
  if (!reais) {
    return undefined;
  }
  const cents = Number(reais.replaceAll(".", "")) * 100 + Number(decimals.padEnd(2, "0"));
  return cents > 0 && Number.isSafeInteger(cents) ? cents : undefined;
}

/** The text of the field for an amount that was saved. */
export function toAmountText(cents: number) {
  return amountText.format(cents / 100);
}
