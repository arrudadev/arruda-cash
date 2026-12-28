import type { IgnoredReason } from "@/features/transactions/lib/transactions";

export type RuleResult = { categoryId: string } | { ignoredReason: IgnoredReason };

export interface Rule {
  id: string;
  text: string;
  categoryId: string | null;
  ignoredReason: IgnoredReason | null;
  /** How many transactions it categorized. */
  transactionCount: number;
}

export interface RulePreview {
  /** Imported transactions that have the words. */
  found: number;
  /** The ones that applying the rule would change. */
  changes: number;
  latest: { id: string; date: string; amountCents: number }[];
}

export const rulesQueryKey = ["rules"] as const;
// Apart from the rules, so that saving or deleting one does not ask again for what a closing panel showed.
export const rulePreviewQueryKey = ["rule-preview"] as const;

export const maxRuleLength = 100;

export function hasEnoughText(text: string) {
  return text.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").length >= 2;
}
