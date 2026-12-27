import { describe, expect, it } from "vitest";
import { toSearchText } from "./search-text";

describe("toSearchText", () => {
  it.each([
    ["PADARIA AÇAÍ FICTÍCIA", "padaria acai ficticia"],
    ["Cafe\u0301", "cafe"],
    ["100% Loja_2", "100% loja_2"],
  ])("turns %j into %j", (text, expected) => {
    expect(toSearchText(text)).toBe(expected);
  });
});
