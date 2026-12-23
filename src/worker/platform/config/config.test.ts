import { describe, expect, it } from "vitest";
import { loadConfig } from "./config";

describe("loadConfig", () => {
  it("maps environment variables to the application config", () => {
    const secret = "a".repeat(32);

    expect(
      loadConfig({ BETTER_AUTH_SECRET: secret, BETTER_AUTH_URL: "https://example.com" }),
    ).toEqual({ auth: { secret, baseURL: "https://example.com" } });
  });

  it("names every invalid variable", () => {
    expect(() => loadConfig({ BETTER_AUTH_SECRET: "short" })).toThrow(
      /BETTER_AUTH_SECRET[\s\S]*BETTER_AUTH_URL/,
    );
  });
});
