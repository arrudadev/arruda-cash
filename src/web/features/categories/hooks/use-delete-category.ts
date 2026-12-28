import { useMutation, useQueryClient } from "@tanstack/react-query";
import { refreshTransactionsAndCategories } from "@/features/transactions/lib/refresh";
import { apiRequest } from "@/global/lib/api-client";

interface Deletion {
  id: string;
  /** Where the transactions of a category in use go: another one, or `none`. */
  moveTo?: string | undefined;
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, moveTo }: Deletion) =>
      apiRequest(`/api/categories/${id}${moveTo ? `?moveTo=${moveTo}` : ""}`, {
        method: "DELETE",
      }),
    onSettled: () => refreshTransactionsAndCategories(queryClient),
  });
}
