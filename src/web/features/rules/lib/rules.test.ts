import { describe, expect, it } from "vitest";
import { maxRuleLength, suggestRuleText } from "./rules";

describe("suggestRuleText", () => {
  it.each([
    ["LOJA EXEMPLO PARC 03/10", "LOJA EXEMPLO"],
    ["Loja Exemplo Parcela 3 de 10", "Loja Exemplo"],
    ["LOJA EXEMPLO PARC03/10", "LOJA EXEMPLO"],
    ["LOJA EXEMPLO - 3/10", "LOJA EXEMPLO"],
    ["LOJA EXEMPLO 000123", "LOJA EXEMPLO"],
    ["LOJA EXEMPLO 12.01 *4321", "LOJA EXEMPLO"],
    ["  Posto Exemplo  ", "Posto Exemplo"],
    ["FARMÁCIA FICTÍCIA 2", "FARMÁCIA FICTÍCIA"],
  ])("leaves the installment and the numbers out of the end of %j", (description, suggestion) => {
    expect(suggestRuleText(description)).toBe(suggestion);
  });

  it.each(["LOJA2", "99 TAXI EXEMPLO", "HOTEL PARC", "COMPRA LOJA EXEMPLO CENTRO"])(
    "keeps what is part of a word or not at the end of %j",
    (description) => {
      expect(suggestRuleText(description)).toBe(description);
    },
  );

  it.each(["PARC 03/10", "123456", "A 12/01", "*** 1"])(
    "keeps the whole of %j, as too little would be left",
    (description) => {
      expect(suggestRuleText(description)).toBe(description);
    },
  );

  it.each([
    ["in the middle of a word", `${"a".repeat(96)} LOJA EXEMPLO`, "a".repeat(96)],
    ["right after a word", `${"a".repeat(95)} LOJA EXEMPLO`, `${"a".repeat(95)} LOJA`],
    ["after a number", `${"a".repeat(96)} 12 LOJA`, "a".repeat(96)],
  ])("cuts whole words to fit, %s", (_, description, suggestion) => {
    const text = suggestRuleText(description);

    expect(text).toBe(suggestion);
    expect(text.length).toBeLessThanOrEqual(maxRuleLength);
  });
});
