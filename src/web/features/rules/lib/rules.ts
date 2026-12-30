import type { IgnoredReason } from "@/features/transactions/lib/transactions";

export type RuleResult = { categoryId: string } | { ignoredReason: IgnoredReason };

export interface Rule {
  id: string;
  text: string;
  categoryId: string | null;
  ignoredReason: IgnoredReason | null;
  transactionCount: number;
}

export interface MatchingRules {
  /** The rules with words in the transaction, the one that wins first. */
  ruleIds: string[];
  /** What the transaction has now. */
  categoryId: string | null;
  ignoredReason: IgnoredReason | null;
}

export interface RulePreview {
  found: number;
  /** What applying would reach, even if it already has the result of the rule. Not the one asked about. */
  changes: number;
  latest: { id: string; date: string; amountCents: number }[];
  /** Whether the words are in the transaction asked about, when one is. */
  matches?: boolean;
}

export const rulesQueryKey = ["rules"] as const;
// Apart from the rules, so that saving or deleting one does not ask again for what a closing panel showed.
export const rulePreviewQueryKey = ["rule-preview"] as const;

export const maxRuleLength = 100;

export function hasEnoughText(text: string) {
  return text.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").length >= 2;
}

const trailingInstallmentNumberOrSeparator =
  /(?:(?<![\p{L}\p{M}\p{N}])(?:parc(?:ela)?[^\p{L}\p{M}\p{N}]*)?\p{N}+(?:(?:\s+de\s+|\/)\p{N}+)?|[^\p{L}\p{M}\p{N}])$/iu;

function withoutEnding(text: string) {
  let rest = text;
  while (trailingInstallmentNumberOrSeparator.test(rest)) {
    rest = rest.replace(trailingInstallmentNumberOrSeparator, "");
  }
  return rest;
}

/** The text of a rule made from a transaction, which keeps whole words of its description, so that it matches it. */
export function suggestRuleText(description: string) {
  const whole = description.trim();
  const trimmed = withoutEnding(whole);
  const text = hasEnoughText(trimmed) ? trimmed : whole;
  if (text.length <= maxRuleLength) {
    return text;
  }
  // One more than fits, so that the word that is cut in the middle is told apart from one that ends there.
  return withoutEnding(text.slice(0, maxRuleLength + 1).replace(/[\p{L}\p{M}\p{N}]+$/u, ""));
}
