import { CreditCard, Landmark, PiggyBank } from "lucide-react";
import type { AccountType } from "../lib/accounts";

const icons = { checking: Landmark, savings: PiggyBank, credit_card: CreditCard };

interface AccountIconProps {
  /** `undefined` for an account that is not loaded yet, which is drawn as a checking one. */
  type: AccountType | undefined;
  className?: string;
}

export function AccountIcon({ type = "checking", className }: AccountIconProps) {
  const Icon = icons[type];
  return <Icon aria-hidden className={className} />;
}
