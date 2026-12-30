import { cn } from "cn";
import { Link } from "react-router";
import { formatSpent } from "@/features/transactions/lib/transactions";
import { Card } from "@/global/components/ui/card";
import {
  type AccountGroup,
  type AccountRow,
  type OverviewType,
  transactionsPath,
} from "../lib/overview";

const line = "flex min-h-10 items-center justify-between gap-3 px-4";

interface AccountBreakdownProps {
  month: string;
  type: OverviewType | undefined;
  groups: AccountGroup[];
}

export function AccountBreakdown({ month, type, groups }: AccountBreakdownProps) {
  return (
    <section aria-label="Por conta e cartão" className="min-w-0">
      <Card className="h-full gap-0 py-0">
        <h2 className="px-4 py-3 font-heading text-base font-medium">Por conta e cartão</h2>
        {groups.map((group) => (
          <div key={group.label} className="border-t py-2">
            <h3 className={cn(line, "text-muted-foreground")}>
              <span>{group.label}</span>
              <span className="tabular-nums">{formatSpent(group.spentCents)}</span>
            </h3>
            <ul>
              {group.rows.map((row) => (
                <li key={row.accountId}>
                  <Row month={month} type={type} row={row} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Card>
    </section>
  );
}

function Row({ month, type, row }: Omit<AccountBreakdownProps, "groups"> & { row: AccountRow }) {
  const content = (
    <>
      <span className="truncate">{row.name}</span>
      <span className="font-medium whitespace-nowrap tabular-nums">
        {formatSpent(row.spentCents)}
      </span>
    </>
  );

  if (!row.filterable) {
    return <div className={line}>{content}</div>;
  }
  return (
    <Link
      to={transactionsPath({ month, type, account: row.accountId })}
      className={cn(
        line,
        "outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
      )}
    >
      {content}
    </Link>
  );
}
