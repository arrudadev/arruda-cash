import { TriangleAlert } from "lucide-react";
import { type AccountsOverview, findAccount, nameOf } from "@/features/accounts/lib/accounts";
import { Badge } from "@/global/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/global/components/ui/table";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { formatDay } from "../lib/dates";
import { formatAmount, groupByDay, type Transaction } from "../lib/transactions";

interface TransactionListProps {
  transactions: Transaction[];
  overview: AccountsOverview;
  onReview: (transaction: Transaction) => void;
}

export function TransactionList({ transactions, overview, onReview }: TransactionListProps) {
  const isMobile = useIsMobile();
  const days = groupByDay(transactions);
  const accountName = ({ accountId }: Transaction) => {
    const account = findAccount(overview, accountId);
    return account && nameOf(account);
  };

  if (isMobile) {
    return days.map((day) => (
      <section key={day.date} aria-label={formatDay(day.date)}>
        <h2 className="pb-2 text-sm font-medium text-muted-foreground">{formatDay(day.date)}</h2>
        <ul className="overflow-hidden rounded-xl border bg-card">
          {day.transactions.map((transaction) => (
            <li
              key={transaction.id}
              className="relative flex min-h-16 items-center gap-3 border-t px-4 py-3 text-sm first:border-t-0"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Description transaction={transaction} onReview={onReview} />
                <span className="truncate text-muted-foreground">{accountName(transaction)}</span>
              </div>
              <Amount transaction={transaction} />
            </li>
          ))}
        </ul>
      </section>
    ));
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-4 text-muted-foreground">Descrição</TableHead>
            <TableHead className="w-36 px-4 text-muted-foreground lg:w-48">Conta</TableHead>
            <TableHead className="w-32 px-4 text-right text-muted-foreground lg:w-40">
              Valor
            </TableHead>
          </TableRow>
        </TableHeader>
        {days.map((day) => (
          <TableBody key={day.date} className="border-t first-of-type:border-t-0">
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead scope="rowgroup" colSpan={3} className="px-4">
                {formatDay(day.date)}
              </TableHead>
            </TableRow>
            {day.transactions.map((transaction) => (
              <TableRow key={transaction.id} className="h-12">
                <TableCell className="relative px-4">
                  <Description transaction={transaction} onReview={onReview} />
                </TableCell>
                <TableCell className="truncate px-4 text-muted-foreground">
                  {accountName(transaction)}
                </TableCell>
                <TableCell className="px-4 text-right">
                  <Amount transaction={transaction} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        ))}
      </Table>
    </div>
  );
}

interface DescriptionProps {
  transaction: Transaction;
  onReview: (transaction: Transaction) => void;
}

function Description({ transaction, onReview }: DescriptionProps) {
  const { description, installment, amountCents, needsReview } = transaction;

  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <div className="flex min-w-0 items-center gap-x-2 gap-y-1 md:max-lg:flex-wrap">
        {needsReview ? (
          // Its `after` covers the row on mobile and the cell in the table.
          <button
            type="button"
            onClick={() => onReview(transaction)}
            className="truncate text-left font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
          >
            {description}
          </button>
        ) : (
          <span className="truncate font-medium">{description}</span>
        )}
        {installment && (
          <Badge variant="secondary">
            {installment.number} de {installment.total}
          </Badge>
        )}
        {amountCents > 0 && <Badge variant="outline">Estorno</Badge>}
      </div>
      {needsReview && (
        <span className="flex items-center gap-1.5 text-destructive">
          <TriangleAlert aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">Não aparece mais no banco</span>
        </span>
      )}
    </div>
  );
}

function Amount({ transaction }: { transaction: Transaction }) {
  return (
    <span className="font-medium whitespace-nowrap tabular-nums">
      {formatAmount(transaction.amountCents)}
    </span>
  );
}
