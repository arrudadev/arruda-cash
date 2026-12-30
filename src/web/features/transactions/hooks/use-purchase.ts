import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { transactionsQueryKey } from "../lib/transactions";

export function usePurchase(installmentId: string | undefined) {
  return useQuery({
    queryKey: [...transactionsQueryKey, "purchase", installmentId],
    queryFn: ({ signal }) =>
      apiRequest<{ namesAll: boolean }>(`/api/transactions/${installmentId}/purchase`, { signal }),
    enabled: !!installmentId,
  });
}
