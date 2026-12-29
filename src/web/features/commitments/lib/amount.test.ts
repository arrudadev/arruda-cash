import { describe, expect, it } from "vitest";
import { parseAmount, toAmountText } from "./amount";

describe("parseAmount", () => {
  it.each([
    ["150", 15000],
    ["150,5", 15050],
    ["150,50", 15050],
    ["150,05", 15005],
    ["1.234,56", 123456],
    ["1234,56", 123456],
    ["1.234", 123400],
    ["12.345.678,90", 1234567890],
    ["0,01", 1],
    ["  42,90 ", 4290],
    ["0,29", 29],
    ["1,15", 115],
  ])("reads %j as %i cents", (text, cents) => {
    expect(parseAmount(text)).toBe(cents);
  });

  it.each([
    "",
    "   ",
    "0",
    "0,00",
    "-10",
    "-0,50",
    "10,999",
    "10,",
    ",50",
    "150.50",
    "1.2",
    "12.34,00",
    "0.150",
    "1,234.56",
    "R$ 10",
    "1 000",
    "1e3",
    "dez",
    "99999999999999999",
  ])("refuses %j", (text) => {
    expect(parseAmount(text)).toBeUndefined();
  });
});

describe("toAmountText", () => {
  it.each([
    [15000, "150,00"],
    [123456, "1.234,56"],
    [5, "0,05"],
  ])("writes %i cents as %s, which reads back the same", (cents, text) => {
    expect(toAmountText(cents)).toBe(text);
    expect(parseAmount(text)).toBe(cents);
  });
});
