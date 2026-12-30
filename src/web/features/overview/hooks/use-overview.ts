import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { historyEnd, type Overview, type OverviewType, overviewQueryKey } from "../lib/overview";

export function useOverview(month: string, type: OverviewType | undefined) {
  const until = historyEnd(month);
  const params = new URLSearchParams({ month, until, ...(type && { type }) });

  return useQuery({
    queryKey: [...overviewQueryKey, month, until, type ?? "all"],
    // With its month and type, which label it while another one loads and it is still shown.
    queryFn: async ({ signal }) => ({
      ...(await apiRequest<Overview>(`/api/overview?${params}`, { signal })),
      month,
      type,
    }),
    placeholderData: keepPreviousData,
  });
}
