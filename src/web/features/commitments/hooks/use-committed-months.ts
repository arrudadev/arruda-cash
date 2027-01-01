import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { type CommittedMonth, commitmentsQueryKey } from "../lib/commitments";

export function useCommittedMonths(from: string, until: string, { paused }: { paused: boolean }) {
  return useQuery({
    // Under the key of the commitments, so that a change in them or in the transactions loads it again.
    queryKey: [...commitmentsQueryKey, "months", from, until],
    queryFn: ({ signal }) =>
      apiRequest<{ months: CommittedMonth[] }>(
        `/api/commitments/months?${new URLSearchParams({ from, until })}`,
        { signal },
      ),
    placeholderData: keepPreviousData,
    enabled: !paused,
  });
}
