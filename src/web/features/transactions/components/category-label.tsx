import { CircleAlert, EyeOff } from "lucide-react";
import { ColorDot } from "@/features/categories/components/color-dot";
import type { Category } from "@/features/categories/lib/categories";
import { ignoredReasons, type Transaction } from "../lib/transactions";

interface CategoryProps {
  transaction: Transaction;
  category: Category | undefined;
}

export function CategoryIcon({ transaction, category }: CategoryProps) {
  return (
    <span className="flex size-4 shrink-0 items-center justify-center">
      {transaction.ignoredReason ? (
        <EyeOff aria-hidden className="size-4 text-muted-foreground" />
      ) : category ? (
        <ColorDot color={category.color} />
      ) : (
        <CircleAlert aria-hidden className="size-4 text-warning" />
      )}
    </span>
  );
}

export function CategoryLabel({ transaction, category }: CategoryProps) {
  const { ignoredReason } = transaction;

  return (
    <span className="flex min-w-0 items-center gap-2">
      <CategoryIcon transaction={transaction} category={category} />
      {ignoredReason ? (
        <span className="truncate text-muted-foreground">{ignoredReasons[ignoredReason]}</span>
      ) : category ? (
        <span className="truncate">{category.name}</span>
      ) : (
        <span className="truncate text-warning">Sem categoria</span>
      )}
    </span>
  );
}
