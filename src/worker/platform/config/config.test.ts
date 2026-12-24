import { describe, expect, it } from "vitest";
import { loadConfig } from "./config";

const secret = "a".repeat(32);
const env = { BETTER_AUTH_SECRET: secret, BETTER_AUTH_URL: "https://example.com" };
const pluggyEnv = {
  PLUGGY_CLIENT_ID: "client-id",
  PLUGGY_CLIENT_SECRET: "client-secret",
  PLUGGY_OWNER_USER_ID: "owner-id",
};

describe("loadConfig", () => {
  it("maps environment variables to the application config", () => {
    expect(loadConfig(env)).toEqual({
      auth: { secret, baseURL: "https://example.com" },
      pluggy: undefined,
    });
  });

  it("names every invalid variable", () => {
    expect(() => loadConfig({ BETTER_AUTH_SECRET: "short" })).toThrow(
      /BETTER_AUTH_SECRET[\s\S]*BETTER_AUTH_URL/,
    );
  });

  it("reads the Pluggy credentials when all of them are set", () => {
    expect(loadConfig({ ...env, ...pluggyEnv }).pluggy).toEqual({
      clientId: "client-id",
      clientSecret: "client-secret",
      ownerUserId: "owner-id",
    });
  });

  it.each(Object.keys(pluggyEnv))("ignores the Pluggy credentials without %s", (name) => {
    expect(loadConfig({ ...env, ...pluggyEnv, [name]: undefined }).pluggy).toBeUndefined();
  });

  it.each(["", "  "])("treats the value %j as missing", (value) => {
    const config = loadConfig({ ...env, ...pluggyEnv, PLUGGY_CLIENT_SECRET: value });

    expect(config.pluggy).toBeUndefined();
  });
});
