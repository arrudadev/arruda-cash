import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { type Category, categoriesQueryKey } from "../lib/categories";

export function useCategories() {
  return useQuery({
    queryKey: categoriesQueryKey,
    queryFn: ({ signal }) => apiRequest<Category[]>("/api/categories", { signal }),
  });
}
