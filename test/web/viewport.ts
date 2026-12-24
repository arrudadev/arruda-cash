import { vi } from "vitest";

/** Makes the media queries of the app match as on a phone, until mocks are restored. */
export function stubMobileViewport() {
  const matchMedia = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...matchMedia(query),
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}
