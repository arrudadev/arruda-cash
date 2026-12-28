import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { apiRequest } from "@/global/lib/api-client";
import { hasEnoughText, type RulePreview, rulePreviewQueryKey } from "../lib/rules";

/** What a rule with `text` would find, asked a moment after the typing stops. */
export function useRulePreview(text: string, ruleId?: string) {
  const typed = text.trim();
  const [searched, setSearched] = useState(typed);

  useEffect(() => {
    const timeout = setTimeout(() => setSearched(typed), 300);
    return () => clearTimeout(timeout);
  }, [typed]);

  const enabled = hasEnoughText(searched);
  const query = useQuery({
    queryKey: [...rulePreviewQueryKey, ruleId, searched],
    // A `POST`, so that the text stays out of the address.
    queryFn: ({ signal }) =>
      apiRequest<RulePreview>("/api/rules/preview", {
        method: "POST",
        body: { text: searched, ...(ruleId && { ruleId }) },
        signal,
      }),
    enabled,
    staleTime: 0,
    gcTime: 0,
    placeholderData: keepPreviousData,
  });

  return {
    preview: enabled ? query.data : undefined,
    updating: searched !== typed || query.isFetching,
    failed: query.isError,
  };
}
