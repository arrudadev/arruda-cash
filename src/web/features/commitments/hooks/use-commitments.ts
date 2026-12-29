import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { commitmentsQueryKey, type MonthCommitments } from "../lib/commitments";

export function useCommitments(month: string) {
  return useQuery({
    queryKey: [...commitmentsQueryKey, month],
    // With its month, which labels it while another one loads and it is still shown.
    queryFn: async ({ signal }) => ({
      ...(await apiRequest<MonthCommitments>(`/api/commitments?month=${month}`, { signal })),
      month,
    }),
    placeholderData: keepPreviousData,
  });
}
