import type { CommittedMonth } from "@/features/commitments/lib/commitments";
import { formatSpent } from "@/features/transactions/lib/transactions";
import { formatMonth } from "@/global/lib/dates";
import { money } from "@/global/lib/money";
import { capitalize, committedCents, historyBars, type MonthSpent } from "../lib/overview";
import type { MonthBar } from "./month-bars";

export function spentBars(months: MonthSpent[], open: string): MonthBar[] {
  return historyBars(months, open).map(({ month, spentCents }) => ({
    month,
    label: `${capitalize(formatMonth(month))}: ${formatSpent(spentCents)}`,
    cents: spentCents,
    segments: [
      {
        key: "spent",
        cents: spentCents,
        className: month === open ? "bg-foreground" : "bg-muted-foreground",
      },
    ],
  }));
}

export function commitmentBars(months: CommittedMonth[], open: string): MonthBar[] {
  return months.map((total) => {
    const { month, billsCents, installmentsCents } = total;
    const cents = committedCents(total);
    const split = `${money.format(installmentsCents / 100)} em parcelas e ${money.format(billsCents / 100)} em contas fixas e assinaturas`;
    return {
      month,
      label: `${capitalize(formatMonth(month))}: ${money.format(cents / 100)}, sendo ${split}`,
      cents,
      segments: [
        { key: "installments", cents: installmentsCents, className: "bg-chart-1" },
        {
          key: "bills",
          cents: billsCents,
          className: month === open ? "bg-foreground" : "bg-muted-foreground",
        },
      ],
    };
  });
}

export function CommitmentLegend() {
  return (
    <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="size-2.5 rounded-xs bg-chart-1" />
        Parcelas
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="size-2.5 rounded-xs bg-muted-foreground" />
        Contas fixas e assinaturas
      </li>
    </ul>
  );
}
