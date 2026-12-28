export const ignoredReasons = [
  "own_transfer",
  "passed_on",
  "card_bill",
  "returned",
  "other",
] as const;

export type IgnoredReason = (typeof ignoredReasons)[number];
