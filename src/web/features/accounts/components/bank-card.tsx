import { CircleAlert } from "lucide-react";
import { useId } from "react";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { type Bank, plural } from "../lib/accounts";
import { AccountRow } from "./account-row";
import { PluggyLink } from "./pluggy-link";

interface BankCardProps {
  bank: Bank;
  firstChoice: boolean;
}

interface Props extends BankCardProps {
  onEditAccount: (accountId: string) => void;
}

export function BankCard({ bank, firstChoice, onEditAccount }: Props) {
  const isMobile = useIsMobile();
  const titleId = useId();
  const expired = bank.active && bank.status === "expired";

  return (
    <section aria-labelledby={titleId} className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center gap-3 p-4">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 id={titleId} className="truncate text-base font-medium">
            {bank.name}
          </h2>
          <Situation bank={bank} firstChoice={firstChoice} />
        </div>
        {expired && !isMobile && <PluggyLink />}
      </div>
      <ul>
        {bank.accounts.map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            bank={bank}
            firstChoice={firstChoice}
            onEdit={() => onEditAccount(account.id)}
          />
        ))}
      </ul>
      {expired && isMobile && (
        <div className="border-t p-4">
          <PluggyLink className="w-full" />
        </div>
      )}
    </section>
  );
}

function Situation({ bank, firstChoice }: BankCardProps) {
  if (bank.active && bank.status !== "ok") {
    return (
      <p className="flex items-start gap-1.5 text-sm text-destructive">
        <CircleAlert aria-hidden className="mt-0.75 size-3.5 shrink-0" />
        {bank.status === "expired"
          ? "A autorização venceu. Renove no Meu Pluggy."
          : "Não foi possível atualizar este banco."}
      </p>
    );
  }

  const found = bank.accounts.filter((account) => !account.isMissing);
  const enabled = found.filter((account) => account.syncEnabled);
  const text = () => {
    if (!bank.active) {
      return "Desativado. O que já entrou continua.";
    }
    if (firstChoice) {
      return plural(found.length, "conta encontrada", "contas encontradas");
    }
    return found.length
      ? `${enabled.length} de ${found.length} sincronizando`
      : "Nenhuma conta encontrada";
  };

  return <p className="text-sm text-muted-foreground">{text()}</p>;
}
