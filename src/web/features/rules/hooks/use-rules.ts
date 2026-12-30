import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { type Rule, rulesQueryKey } from "../lib/rules";

interface RulesOptions {
  paused?: boolean;
  /** Asks again each time it is no longer paused, however recent the list is. */
  fresh?: boolean;
}

export function useRules({ paused = false, fresh = false }: RulesOptions = {}) {
  return useQuery({
    queryKey: rulesQueryKey,
    queryFn: ({ signal }) => apiRequest<Rule[]>("/api/rules", { signal }),
    enabled: !paused,
    ...(fresh && { staleTime: 0 }),
  });
}
