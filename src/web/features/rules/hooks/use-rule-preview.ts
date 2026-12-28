import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { apiRequest } from "@/global/lib/api-client";
import { hasEnoughText, type RulePreview, rulePreviewQueryKey } from "../lib/rules";

interface RulePreviewOptions {
  /** The rule being edited. */
  ruleId?: string | undefined;
  /** The transaction that a rule is being made from. */
  transactionId?: string | undefined;
  /** Keeps what it has, without asking again. */
  paused?: boolean;
}

export function useRulePreview(
  text: string,
  { ruleId, transactionId, paused = false }: RulePreviewOptions = {},
) {
  const typed = text.trim();
  const [searched, setSearched] = useState(typed);

  useEffect(() => {
    const timeout = setTimeout(() => setSearched(typed), 300);
    return () => clearTimeout(timeout);
  }, [typed]);

  const enabled = hasEnoughText(searched);
  const query = useQuery({
    queryKey: [...rulePreviewQueryKey, ruleId, transactionId, searched],
    // A `POST`, so that the text stays out of the address.
    queryFn: ({ signal }) =>
      apiRequest<RulePreview>("/api/rules/preview", {
        method: "POST",
        body: {
          text: searched,
          ...(ruleId && { ruleId }),
          ...(transactionId && { transactionId }),
        },
        signal,
      }),
    enabled: enabled && !paused,
    staleTime: 0,
    gcTime: 0,
    // What another transaction had says nothing about this one.
    placeholderData: (previous, last) =>
      last?.queryKey[2] === transactionId ? previous : undefined,
  });

  return {
    preview: enabled ? query.data : undefined,
    updating: searched !== typed || query.isFetching,
    failed: query.isError,
  };
}
