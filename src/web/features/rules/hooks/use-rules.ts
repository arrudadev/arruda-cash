import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { type Rule, rulesQueryKey } from "../lib/rules";

export function useRules({ paused = false }: { paused?: boolean } = {}) {
  return useQuery({
    queryKey: rulesQueryKey,
    queryFn: ({ signal }) => apiRequest<Rule[]>("/api/rules", { signal }),
    enabled: !paused,
  });
}
