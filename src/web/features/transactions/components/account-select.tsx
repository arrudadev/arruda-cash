import type { ComponentProps } from "react";
import { type Bank, nameOf } from "@/features/accounts/lib/accounts";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/global/components/ui/select";

const all = "all";
const allLabel = "Todas as contas";

interface AccountSelectProps
  extends Pick<ComponentProps<typeof SelectTrigger>, "id" | "className" | "aria-label"> {
  banks: Bank[];
  accountId: string | undefined;
  onChange: (accountId: string | undefined) => void;
}

export function AccountSelect({ banks, accountId, onChange, ...trigger }: AccountSelectProps) {
  const selected = banks.flatMap((bank) => bank.accounts).find(({ id }) => id === accountId);

  return (
    <Select
      value={accountId ?? all}
      onValueChange={(value) => onChange(value === all || !value ? undefined : value)}
    >
      <SelectTrigger {...trigger}>
        <SelectValue>{selected ? nameOf(selected) : allLabel}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          <SelectItem value={all}>{allLabel}</SelectItem>
        </SelectGroup>
        {banks
          .filter((bank) => bank.accounts.length)
          .map((bank) => (
            <SelectGroup key={bank.id}>
              <SelectLabel>{bank.name}</SelectLabel>
              {bank.accounts.map((account) => (
                <SelectItem key={account.id} value={account.id}>
                  {nameOf(account)}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
      </SelectContent>
    </Select>
  );
}
