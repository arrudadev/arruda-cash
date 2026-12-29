import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { commitmentsQueryKey, type MonthCommitments } from "../lib/commitments";

export function useCommitments(month: string) {
  return useQuery({
    queryKey: [...commitmentsQueryKey, month],
    queryFn: ({ signal }) =>
      apiRequest<MonthCommitments>(`/api/commitments?month=${month}`, { signal }),
    placeholderData: keepPreviousData,
  });
}
