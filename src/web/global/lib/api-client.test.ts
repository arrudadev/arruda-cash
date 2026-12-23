import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "./api-client";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("apiRequest", () => {
  it("sends JSON and returns the parsed response", async () => {
    fetchMock.mockResolvedValue(Response.json({ id: "1" }, { status: 201 }));

    await expect(
      apiRequest("/api/items", { method: "POST", body: { name: "a" } }),
    ).resolves.toEqual({
      id: "1",
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/items", {
      method: "POST",
      body: '{"name":"a"}',
      headers: { "content-type": "application/json" },
    });
  });

  it("accepts empty responses", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await expect(apiRequest("/api/items/1", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("exposes the code and issues of an API error", async () => {
    const issues = [{ path: "name", message: "Required" }];
    fetchMock.mockResolvedValue(
      Response.json({ error: { code: "VALIDATION_ERROR", issues } }, { status: 400 }),
    );

    await expect(apiRequest("/api/items")).rejects.toMatchObject({
      status: 400,
      code: "VALIDATION_ERROR",
      issues,
      message: "Confira os dados informados e tente novamente.",
    });
  });

  it("handles errors that are not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 502 }));

    await expect(apiRequest("/api/items")).rejects.toMatchObject({ status: 502, code: "UNKNOWN" });
  });

  it("explains connection failures", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(apiRequest("/api/items")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      message: expect.stringContaining("Sem conexão"),
    });
  });

  it("does not turn a cancelled request into a connection failure", async () => {
    const controller = new AbortController();
    controller.abort();
    fetchMock.mockRejectedValue(controller.signal.reason);

    await expect(apiRequest("/api/items", { signal: controller.signal })).rejects.toBe(
      controller.signal.reason,
    );
  });
});
