import { cn } from "cn";
import { ChevronRight, TriangleAlert } from "lucide-react";
import { type AccountsOverview, findAccount, nameOf } from "@/features/accounts/lib/accounts";
import type { Category } from "@/features/categories/lib/categories";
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
import { formatDay } from "@/global/lib/dates";
import {
  type DayTotal,
  descriptionOf,
  formatAmount,
  formatSpent,
  groupByDay,
  ignoredReasons,
  type Transaction,
} from "../lib/transactions";
import { CategoryIcon, CategoryLabel } from "./category-label";

interface TransactionListProps {
  transactions: Transaction[];
  dayTotals: DayTotal[];
  overview: AccountsOverview;
  categories: Category[];
  onOpen: (transaction: Transaction) => void;
}

export function TransactionList({
  transactions,
  dayTotals,
  overview,
  categories,
  onOpen,
}: TransactionListProps) {
  const isMobile = useIsMobile();
  const days = groupByDay(transactions);
  const accountName = ({ accountId }: Transaction) => {
    const account = findAccount(overview, accountId);
    return account && nameOf(account);
  };
  const categoryOf = ({ categoryId }: Transaction) =>
    categories.find(({ id }) => id === categoryId);
  const totalOf = (date: string) => {
    const total = dayTotals.find((day) => day.date === date);
    return total && formatSpent(total.spentCents);
  };

  if (isMobile) {
    return days.map((day) => {
      const total = totalOf(day.date);
      return (
        <section key={day.date} aria-label={formatDay(day.date)}>
          <div className="flex justify-between gap-3 pr-4 pb-2 text-sm font-medium text-muted-foreground">
            <h2>{formatDay(day.date)}</h2>
            {total && (
              <span className="whitespace-nowrap tabular-nums">
                <span className="sr-only">Total do dia: </span>
                {total}
              </span>
            )}
          </div>
          <ul className="overflow-hidden rounded-xl border bg-card">
            {day.transactions.map((transaction) => (
              <li
                key={transaction.id}
                className={cn(
                  "relative flex min-h-16 items-center gap-3 border-t px-4 py-3 text-sm first:border-t-0",
                  transaction.ignoredReason && "text-muted-foreground",
                )}
              >
                <CategoryIcon transaction={transaction} category={categoryOf(transaction)} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Description transaction={transaction} onOpen={onOpen} />
                  <Details
                    transaction={transaction}
                    category={categoryOf(transaction)}
                    accountName={accountName(transaction)}
                  />
                </div>
                <Amount transaction={transaction} />
              </li>
            ))}
          </ul>
        </section>
      );
    });
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-4 text-muted-foreground">Descrição</TableHead>
            <TableHead className="w-36 px-2 text-muted-foreground lg:w-44 lg:px-4 xl:w-48">
              Categoria
            </TableHead>
            {/* Hidden by width, not by display: the `colSpan` of a day would add a column in its place. */}
            <TableHead className="w-0 px-0 text-muted-foreground lg:w-40 lg:px-4 xl:w-48">
              <span className="hidden lg:inline">Conta</span>
            </TableHead>
            <TableHead className="w-32 px-4 text-right text-muted-foreground xl:w-40">
              Valor
            </TableHead>
            <TableHead className="w-10 px-0">
              <span className="sr-only">Abrir</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        {days.map((day) => (
          <TableBody key={day.date} className="border-t first-of-type:border-t-0">
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead scope="rowgroup" colSpan={3} className="px-4">
                {formatDay(day.date)}
              </TableHead>
              <TableCell className="px-4 text-right font-medium text-muted-foreground tabular-nums">
                {totalOf(day.date)}
              </TableCell>
              <TableCell className="px-0" />
            </TableRow>
            {day.transactions.map((transaction) => (
              <TableRow
                key={transaction.id}
                className={cn(
                  "relative h-12",
                  transaction.ignoredReason && "text-muted-foreground",
                )}
              >
                <TableCell className="px-4">
                  <Description transaction={transaction} onOpen={onOpen} showRefund />
                  {/* Between `md` and `lg` there is no room for the column of the account. */}
                  <span className="block truncate text-muted-foreground lg:hidden">
                    {accountName(transaction)}
                  </span>
                </TableCell>
                <TableCell className="px-2 lg:px-4">
                  <CategoryLabel transaction={transaction} category={categoryOf(transaction)} />
                </TableCell>
                <TableCell className="px-0 text-muted-foreground lg:px-4">
                  <span className="hidden truncate lg:block">{accountName(transaction)}</span>
                </TableCell>
                <TableCell className="px-4 text-right">
                  <Amount transaction={transaction} />
                </TableCell>
                <TableCell className="px-0">
                  <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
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
  onOpen: (transaction: Transaction) => void;
  /** On mobile, the line under the description tells it. */
  showRefund?: boolean;
}

function Description({ transaction, onOpen, showRefund }: DescriptionProps) {
  const { installment, amountCents, needsReview } = transaction;

  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <div className="flex min-w-0 items-center gap-x-2 gap-y-1 md:max-lg:flex-wrap">
        {/* Its `after` covers the whole row. */}
        <button
          type="button"
          onClick={() => onOpen(transaction)}
          className="truncate text-left font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
        >
          {descriptionOf(transaction)}
        </button>
        {installment && (
          <Badge variant="secondary">
            {installment.number} de {installment.total}
          </Badge>
        )}
        {showRefund && amountCents > 0 && <Badge variant="outline">Estorno</Badge>}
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

interface DetailsProps {
  transaction: Transaction;
  category: Category | undefined;
  accountName: string | undefined;
}

function Details({ transaction, category, accountName }: DetailsProps) {
  const { ignoredReason, amountCents } = transaction;
  const refund = amountCents > 0;

  if (!ignoredReason && !category) {
    return <span className="truncate text-warning">Sem categoria{refund && ", estorno"}</span>;
  }
  const details = ignoredReason
    ? [ignoredReasons[ignoredReason], accountName]
    : [category?.name, refund ? "estorno" : accountName];
  return (
    <span className="truncate text-muted-foreground">{details.filter(Boolean).join(", ")}</span>
  );
}

function Amount({ transaction }: { transaction: Transaction }) {
  return (
    <span className="font-medium whitespace-nowrap tabular-nums">
      {formatAmount(transaction.amountCents)}
    </span>
  );
}
