import { describe, expect, it } from "vitest";
import { overview } from "../../../../../test/web/accounts-fixtures";
import { canStartSync, formatSyncedAt } from "./accounts";

describe("canStartSync", () => {
  it("is true once the accounts were chosen", () => {
    expect(canStartSync(overview())).toBe(true);
  });

  it.each([
    ["the accounts did not load", undefined],
    ["the user cannot synchronize", overview({ canSync: false })],
    ["the accounts were never chosen", overview({ firstChoice: true })],
    ["there is no bank", overview({ banks: [] })],
  ])("is false when %s", (_, accounts) => {
    expect(canStartSync(accounts)).toBe(false);
  });
});

describe("formatSyncedAt", () => {
  const now = new Date(2025, 2, 1, 15, 0);

  it.each([
    [new Date(2025, 2, 1, 9, 12), "Sincronizado hoje às 9h12"],
    [new Date(2025, 2, 1, 0, 5), "Sincronizado hoje às 0h05"],
    [new Date(2025, 1, 28, 23, 59), "Sincronizado ontem às 23h59"],
    [new Date(2025, 0, 12, 18, 30), "Sincronizado em 12/01 às 18h30"],
  ])("describes %s", (date, text) => {
    expect(formatSyncedAt(date.toISOString(), now)).toBe(text);
  });
});
