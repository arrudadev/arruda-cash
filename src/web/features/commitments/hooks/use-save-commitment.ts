import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { type CommitmentData, commitmentsQueryKey } from "../lib/commitments";

interface CommitmentForm extends CommitmentData {
  /** Without one, it is created. */
  id?: string | undefined;
}

export function useSaveCommitment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...body }: CommitmentForm) =>
      apiRequest(id ? `/api/commitments/${id}` : "/api/commitments", {
        method: id ? "PATCH" : "POST",
        body,
      }),
    // A refusal may mean that the list is out of date, so it is loaded again too.
    onSettled: () => queryClient.invalidateQueries({ queryKey: commitmentsQueryKey }),
  });
}
