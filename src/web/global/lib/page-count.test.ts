import { describe, expect, it } from "vitest";
import { pageCount } from "./page-count";

describe("pageCount", () => {
  it.each([
    [0, 25, 1],
    [25, 25, 1],
    [26, 25, 2],
    [64, 25, 3],
    [64, 50, 2],
  ])("needs, for %i items of %i a page, %i pages", (total, pageSize, pages) => {
    expect(pageCount(total, pageSize)).toBe(pages);
  });
});
