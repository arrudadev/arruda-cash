import { cn } from "cn";
import { CreditCard, Landmark, PiggyBank } from "lucide-react";
import { Switch } from "@/global/components/ui/switch";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { useUpdateAccount } from "../hooks/use-update-account";
import { type Account, type Bank, nameOf, typeLabels } from "../lib/accounts";

const icons = { checking: Landmark, savings: PiggyBank, credit_card: CreditCard };

const notFound = "Não encontrada no banco";

interface AccountRowProps {
  account: Account;
  bank: Bank;
  firstChoice: boolean;
}

export function AccountRow({ account, bank, firstChoice }: AccountRowProps) {
  const isMobile = useIsMobile();
  const update = useUpdateAccount();
  const Icon = icons[account.type];
  const name = nameOf(account);
  const unavailable = account.isMissing || !bank.active;

  const label = account.lastDigits
    ? `${typeLabels[account.type]}, final ${account.lastDigits}`
    : typeLabels[account.type];
  const note = () => {
    if (account.isMissing) {
      return notFound;
    }
    return !firstChoice && !account.syncEnabled ? "Não sincroniza" : undefined;
  };

  return (
    <li className="flex h-16 items-center gap-3 border-t px-4">
      <div
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3",
          !account.syncEnabled && "text-muted-foreground",
          unavailable && "text-muted-foreground opacity-50",
        )}
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <Icon aria-hidden className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-medium">{name}</span>
          <span className="truncate text-sm text-muted-foreground">
            {isMobile && account.isMissing ? notFound : label}
          </span>
        </span>
        {!isMobile && <span className="text-sm text-muted-foreground">{note()}</span>}
      </div>
      <Switch
        checked={account.syncEnabled}
        disabled={unavailable}
        onCheckedChange={(syncEnabled) => update.mutate({ id: account.id, syncEnabled })}
        aria-label={`Sincronizar ${name}, ${bank.name}`}
        // Makes the touch target 44 px high.
        className="max-md:after:-inset-y-3.25"
      />
    </li>
  );
}
