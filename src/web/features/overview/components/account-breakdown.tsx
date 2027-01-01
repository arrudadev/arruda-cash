import { AccountIcon } from "@/features/accounts/components/account-icon";
import type { AccountsOverview } from "@/features/accounts/lib/accounts";
import { formatSpent } from "@/features/transactions/lib/transactions";
import { ChoiceField } from "@/global/components/choice-field";
import { formatMonthName } from "@/global/lib/dates";
import {
  type AccountKind,
  type AccountSpent,
  accountKinds,
  accountRows,
  type Breakdown,
} from "../lib/overview";
import { BreakdownRow } from "./breakdown-row";
import { SectionCard } from "./section-card";

const options = Object.entries(accountKinds).map(([value, label]) => ({
  value: value as AccountKind,
  label,
}));

const nothing: Record<AccountKind, string> = {
  all: "Nenhuma conta ou cartão",
  accounts: "Nenhuma conta",
  cards: "Nenhum cartão",
};

interface AccountBreakdownProps {
  title: string;
  month: string;
  totals: AccountSpent[];
  accounts: AccountsOverview;
  kind: AccountKind;
  onKindChange: (kind: AccountKind) => void;
  onOpen: (breakdown: Breakdown) => void;
}

export function AccountBreakdown({
  title,
  month,
  totals,
  accounts,
  kind,
  onKindChange,
  onOpen,
}: AccountBreakdownProps) {
  const { rows, spentCents } = accountRows(totals, accounts, kind);

  return (
    <SectionCard
      title={title}
      description={formatSpent(spentCents)}
      action={
        <ChoiceField
          hideLabel
          label="Contas ou cartões"
          className="w-56"
          value={kind}
          options={options}
          onChange={onKindChange}
        />
      }
    >
      {rows.length ? (
        <ul>
          {rows.map((row) => (
            <li key={row.accountId} className="border-t">
              <BreakdownRow
                icon={<AccountIcon type={row.type} className="size-4 text-muted-foreground" />}
                name={row.name}
                spentCents={row.spentCents}
                share={row.share}
                width={row.width}
                barClassName="bg-muted-foreground"
                onOpen={row.filterable ? () => onOpen({ accountId: row.accountId }) : undefined}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t p-4 text-muted-foreground">
          {nothing[kind]} em {formatMonthName(month)}.
        </p>
      )}
    </SectionCard>
  );
}
