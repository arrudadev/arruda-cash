import type { Rule, RulePreview } from "@/features/rules/lib/rules";

export function rule(changes: Partial<Rule> = {}): Rule {
  return {
    id: "rule-1",
    text: "MERCADO EXEMPLO",
    categoryId: "category-1",
    ignoredReason: null,
    transactionCount: 0,
    ...changes,
  };
}

export function preview(changes: Partial<RulePreview> = {}): RulePreview {
  return {
    found: 3,
    changes: 3,
    latest: [
      { id: "1", date: "2026-01-09", amountCents: -6240 },
      { id: "2", date: "2026-01-05", amountCents: -12990 },
      { id: "3", date: "2026-01-02", amountCents: -4500 },
    ],
    ...changes,
  };
}
