import { useMutation, useQueryClient } from "@tanstack/react-query";
import { refreshTransactionsAndUsage } from "@/features/transactions/lib/refresh";
import { apiRequest } from "@/global/lib/api-client";
import { type Category, type CategoryColor, categoriesQueryKey } from "../lib/categories";

interface CategoryForm {
  id?: string;
  name: string;
  color: CategoryColor;
  commitment: boolean;
}

export function useSaveCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    // Only creating answers with something.
    mutationFn: ({ id, ...body }: CategoryForm) =>
      apiRequest<Omit<Category, "transactionCount" | "ruleCount"> | undefined>(
        id ? `/api/categories/${id}` : "/api/categories",
        { method: id ? "PATCH" : "POST", body },
      ),
    // Whoever created it can pick it right away, even if the list does not load again.
    onSuccess: (created) => {
      if (created) {
        queryClient.setQueryData<Category[]>(
          categoriesQueryKey,
          (list) => list && [...list, { ...created, transactionCount: 0, ruleCount: 0 }],
        );
      }
    },
    // A refusal may mean that the list is out of date, so it is loaded again too. A new category has nothing in it.
    onSettled: (_data, _error, { id }) =>
      id
        ? refreshTransactionsAndUsage(queryClient)
        : queryClient.invalidateQueries({ queryKey: categoriesQueryKey }),
  });
}
