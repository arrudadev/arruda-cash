import { CircleHelp, Info } from "lucide-react";
import { Notice } from "@/global/components/notice";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { plural } from "@/global/lib/plural";
import { type Account, type AccountsOverview, nameOf } from "../lib/accounts";

export function AccountsNotice({ overview }: { overview: AccountsOverview }) {
  const isMobile = useIsMobile();
  const banks = overview.banks
    .filter((bank) => bank.active)
    .map(({ name, accounts }) => ({
      name,
      accounts: accounts.filter((account) => !account.isMissing),
    }));

  if (overview.firstChoice) {
    const withAccounts = banks.filter((bank) => bank.accounts.length);
    const accounts = withAccounts.flatMap((bank) => bank.accounts);
    if (!accounts.length) {
      return null;
    }
    return (
      <Notice
        icon={Info}
        title={`Encontramos ${plural(accounts.length, "conta", "contas")} em ${plural(withAccounts.length, "banco", "bancos")}`}
        description="Nada é importado antes de você escolher."
      />
    );
  }

  const added = banks.flatMap((bank) =>
    bank.accounts.filter((account) => account.isNew).map((account) => ({ bank, account })),
  );
  const [first] = added;
  if (!first) {
    return null;
  }
  return added.length === 1 ? (
    <Notice
      icon={CircleHelp}
      title={`1 conta nova no ${first.bank.name}`}
      description={oneIsOff(first.account, isMobile)}
    />
  ) : (
    <Notice
      icon={CircleHelp}
      title={`${added.length} contas novas`}
      description="Estão desligadas até você ativar."
    />
  );
}

// A card is masculine in Portuguese and the other accounts are feminine.
function oneIsOff(account: Account, isMobile: boolean) {
  const [article, off] = account.type === "credit_card" ? ["O", "desligado"] : ["A", "desligada"];
  const subject = isMobile ? "Está" : `${article} ${nameOf(account)} está`;

  return `${subject} ${off} até você ativar.`;
}
