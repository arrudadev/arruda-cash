import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { type CategoryColor, categoriesQueryKey } from "../lib/categories";

interface CategoryForm {
  id?: string;
  name: string;
  color: CategoryColor;
}

export function useSaveCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...body }: CategoryForm) =>
      apiRequest(id ? `/api/categories/${id}` : "/api/categories", {
        method: id ? "PATCH" : "POST",
        body,
      }),
    // A refusal may mean that the list is out of date, so it is loaded again too.
    onSettled: () => queryClient.invalidateQueries({ queryKey: categoriesQueryKey }),
  });
}
