import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { type CommittedMonth, commitmentsQueryKey } from "../lib/commitments";

interface Period {
  first: string;
  from: string;
  until: string;
}

export function useCommittedMonths(
  { first, from, until }: Period,
  { paused }: { paused: boolean },
) {
  return useQuery({
    // Under the key of the commitments, so that a change in them or in the transactions loads it again.
    queryKey: [...commitmentsQueryKey, "months", from, until],
    // With its first month, which the bars are drawn from while another period loads and they are still shown.
    queryFn: async ({ signal }) => ({
      ...(await apiRequest<{ months: CommittedMonth[] }>(
        `/api/commitments/months?${new URLSearchParams({ from, until })}`,
        { signal },
      )),
      first,
    }),
    placeholderData: keepPreviousData,
    enabled: !paused,
  });
}
