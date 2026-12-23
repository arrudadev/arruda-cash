import { QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "./api-client";
import { clearUserData, createQueryClient, sessionQueryKey } from "./query-client";

describe("createQueryClient", () => {
  it("checks the session again when the API answers 401, without retrying", async () => {
    const queryClient = createQueryClient();
    const getSession = vi.fn(async () => null);
    const stop = new QueryObserver(queryClient, {
      queryKey: sessionQueryKey,
      queryFn: getSession,
      initialData: null,
    }).subscribe(() => {});
    const load = vi.fn(async () => {
      throw new ApiError(401, "UNAUTHORIZED");
    });

    await expect(queryClient.query({ queryKey: ["items"], queryFn: load })).rejects.toThrow();

    expect(load).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(getSession).toHaveBeenCalledOnce());
    stop();
  });
});

describe("clearUserData", () => {
  it("keeps only the session", () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(sessionQueryKey, null);
    queryClient.setQueryData(["items"], ["private"]);

    clearUserData(queryClient);

    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .map(({ queryKey }) => queryKey),
    ).toEqual([sessionQueryKey]);
  });
});
