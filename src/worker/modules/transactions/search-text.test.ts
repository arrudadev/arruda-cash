import { describe, expect, it } from "vitest";
import { toMatchText, toSearchText } from "./search-text";

describe("toSearchText", () => {
  it.each([
    ["PADARIA AÇAÍ FICTÍCIA", "padaria acai ficticia"],
    ["Cafe\u0301", "cafe"],
    ["100% Loja_2", "100% loja_2"],
  ])("turns %j into %j", (text, expected) => {
    expect(toSearchText(text)).toBe(expected);
  });
});

describe("toMatchText", () => {
  it.each([
    ["Posto Exemplo PARC 03/10", "posto exemplo parc 03 10"],
    ["  PADARIA-AÇAÍ *Fictícia*  ", "padaria acai ficticia"],
    ["100% Loja_2 – Filial", "100 loja 2 filial"],
    ["***", ""],
  ])("turns %j into %j", (text, expected) => {
    expect(toMatchText(text)).toBe(expected);
  });
});
