import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { accountsQueryKey } from "../lib/accounts";

interface AccountForm {
  id: string;
  displayName: string;
  syncEnabled?: boolean;
}

export function useSaveAccount() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...changes }: AccountForm) =>
      apiRequest(`/api/accounts/${id}`, { method: "PATCH", body: changes }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountsQueryKey }),
  });
}
