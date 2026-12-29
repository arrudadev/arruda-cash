import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { commitmentsQueryKey } from "../lib/commitments";

export function useDeleteCommitment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => apiRequest(`/api/commitments/${id}`, { method: "DELETE" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: commitmentsQueryKey }),
  });
}
