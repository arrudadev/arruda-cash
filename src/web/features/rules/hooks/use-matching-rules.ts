import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { type MatchingRules, rulesQueryKey } from "../lib/rules";

interface MatchingRulesOptions {
  /** Changes each time the transaction is opened, so that what it had the time before is not shown. */
  opening: number;
  paused: boolean;
}

export function useMatchingRules(
  transactionId: string | undefined,
  { opening, paused }: MatchingRulesOptions,
) {
  return useQuery({
    // Under the key of the rules, so that whatever changes one of them asks again.
    queryKey: [...rulesQueryKey, "matching", transactionId, opening],
    queryFn: ({ signal }) =>
      apiRequest<MatchingRules>(`/api/rules/matching/${transactionId}`, { signal }),
    enabled: !!transactionId && !paused,
    staleTime: 0,
    gcTime: 0,
  });
}
