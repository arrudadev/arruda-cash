import { describe, expect, it } from "vitest";
import { firstDayToRead } from "./read-period";

describe("firstDayToRead", () => {
  const startedAt = new Date("2026-03-10T12:00:00Z");

  it("goes back 12 months in the first read", () => {
    expect(firstDayToRead(startedAt, null)).toBe("2025-03-10");
  });

  it("goes back to the last day of February from the 29th", () => {
    expect(firstDayToRead(new Date("2028-02-29T12:00:00Z"), null)).toBe("2027-02-28");
  });

  it("goes back 90 days from the last complete read, however long ago it was", () => {
    expect(firstDayToRead(startedAt, new Date("2026-03-09T12:00:00Z"))).toBe("2025-12-09");
    expect(firstDayToRead(startedAt, new Date("2024-03-09T12:00:00Z"))).toBe("2023-12-10");
  });
});
