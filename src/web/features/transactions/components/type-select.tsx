import type { ComponentProps } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/global/components/ui/select";
import { isTransactionType, type TransactionType, transactionTypes } from "../lib/transactions";

const all = "all";
const allLabel = "Tudo";

interface TypeSelectProps
  extends Pick<ComponentProps<typeof SelectTrigger>, "id" | "className" | "aria-label"> {
  type: TransactionType | undefined;
  onChange: (type: TransactionType | undefined) => void;
}

export function TypeSelect({ type, onChange, ...trigger }: TypeSelectProps) {
  return (
    <Select
      value={type ?? all}
      onValueChange={(value) => onChange(isTransactionType(value) ? value : undefined)}
    >
      <SelectTrigger {...trigger}>
        <SelectValue>{type ? transactionTypes[type] : allLabel}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectItem value={all}>{allLabel}</SelectItem>
        {Object.entries(transactionTypes).map(([value, label]) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
