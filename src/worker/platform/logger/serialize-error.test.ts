import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { serializeError } from "./serialize-error";

describe("serializeError", () => {
  it("keeps what is needed to find the failure", () => {
    const error = new Error("outer", { cause: new TypeError("inner") });

    expect(serializeError(error)).toMatchObject({
      type: "Error",
      message: "outer",
      stack: expect.stringMatching(/^at .*serialize-error\.test/),
      cause: { type: "TypeError", message: "inner" },
    });
  });

  it("drops query parameters, even from the stack and from nested causes", () => {
    const failedQuery = new DrizzleQueryError(
      "insert into user values (?, ?)",
      ["ana@example.com", "\n    at home"],
      new Error("UNIQUE constraint failed: user.email"),
    );

    const output = JSON.stringify(serializeError(new Error("outer", { cause: failedQuery })));

    expect(output).toContain("insert into user values (?, ?)");
    expect(output).toContain("UNIQUE constraint failed: user.email");
    expect(output).not.toContain("ana@example.com");
    expect(output).not.toContain("at home");
  });

  it("ignores extra properties", () => {
    const error = Object.assign(new Error("boom"), { email: "ana@example.com" });

    expect(JSON.stringify(serializeError(error))).not.toContain("ana@example.com");
  });
});
