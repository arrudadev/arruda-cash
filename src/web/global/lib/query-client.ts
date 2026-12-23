import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api-client";

export const sessionQueryKey = ["auth", "session"] as const;

export function createQueryClient() {
  const queryClient: QueryClient = new QueryClient({
    defaultOptions: { queries: { retry: shouldRetry, staleTime: 30_000 } },
    queryCache: new QueryCache({ onError: refreshExpiredSession }),
    mutationCache: new MutationCache({ onError: refreshExpiredSession }),
  });

  function refreshExpiredSession(error: Error) {
    if (error instanceof ApiError && error.status === 401) {
      void queryClient.invalidateQueries({ queryKey: sessionQueryKey });
    }
  }

  return queryClient;
}

/** Forgets everything loaded for the current user, so the next one never sees it. */
export function clearUserData(queryClient: QueryClient) {
  queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== sessionQueryKey[0] });
}

function shouldRetry(failureCount: number, error: Error) {
  const isRejection = error instanceof ApiError && error.status >= 400 && error.status < 500;
  return failureCount < 1 && !isRejection;
}
