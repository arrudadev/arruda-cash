import type { Category } from "@/features/categories/lib/categories";

export function category(changes: Partial<Category> = {}): Category {
  return {
    id: "category-1",
    name: "Mercado",
    color: "pink",
    commitment: false,
    transactionCount: 0,
    ruleCount: 0,
    ...changes,
  };
}
