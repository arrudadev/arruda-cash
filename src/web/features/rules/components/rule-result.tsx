import { EyeOff } from "lucide-react";
import { ColorDot } from "@/features/categories/components/color-dot";
import type { Category } from "@/features/categories/lib/categories";
import { ignoredReasons } from "@/features/transactions/lib/transactions";
import type { Rule } from "../lib/rules";

export function resultOf({ ignoredReason }: Rule, category: Category | undefined) {
  return ignoredReason
    ? `Não contar, ${ignoredReasons[ignoredReason].toLowerCase()}`
    : (category?.name ?? "");
}

export function ResultIcon({ rule, category }: { rule: Rule; category: Category | undefined }) {
  return (
    <span className="flex size-4 shrink-0 items-center justify-center">
      {rule.ignoredReason ? (
        <EyeOff aria-hidden className="size-4 text-muted-foreground" />
      ) : (
        category && <ColorDot color={category.color} />
      )}
    </span>
  );
}

/** Takes the click of the whole row, which has to be `relative`. */
export function OpenRuleButton({ rule, onOpen }: { rule: Rule; onOpen: (rule: Rule) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(rule)}
      className="truncate text-left text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
    >
      {rule.text}
    </button>
  );
}
