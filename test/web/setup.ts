import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// jsdom has no media queries. Tests run on a desktop unless they replace this.
if (typeof window !== "undefined") {
  window.matchMedia ??= (query) =>
    ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  if (typeof localStorage !== "undefined") {
    localStorage.clear();
  }
});
