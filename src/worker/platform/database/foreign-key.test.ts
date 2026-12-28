import { describe, expect, it } from "vitest";
import { isForeignKeyViolation } from "./foreign-key";

const refused = new Error("D1_ERROR: FOREIGN KEY constraint failed: SQLITE_CONSTRAINT");

describe("isForeignKeyViolation", () => {
  it.each([
    ["from D1", refused],
    ["wrapped by the query that failed", new Error("Failed query", { cause: refused })],
  ])("recognizes it %s", (_, error) => {
    expect(isForeignKeyViolation(error)).toBe(true);
  });

  it.each([
    ["another constraint", new Error("D1_ERROR: CHECK constraint failed: SQLITE_CONSTRAINT")],
    ["a query that only mentions it", new Error("Failed query: FOREIGN KEY constraint failed")],
    ["what is not an error", "FOREIGN KEY constraint failed"],
  ])("does not take %s for it", (_, error) => {
    expect(isForeignKeyViolation(error)).toBe(false);
  });
});
