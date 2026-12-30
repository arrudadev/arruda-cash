import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { historyEnd, type Overview, overviewQueryKey } from "../lib/overview";

export function useOverview(month: string) {
  const until = historyEnd(month);

  return useQuery({
    queryKey: [...overviewQueryKey, month, until],
    // With its month, which labels it while another one loads and it is still shown.
    queryFn: async ({ signal }) => ({
      ...(await apiRequest<Overview>(`/api/overview?month=${month}&until=${until}`, { signal })),
      month,
    }),
    placeholderData: keepPreviousData,
  });
}
