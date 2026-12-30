import { cn } from "cn";
import { CalendarClock, ChevronRight, TriangleAlert } from "lucide-react";
import { type AccountsOverview, findAccount, nameOf } from "@/features/accounts/lib/accounts";
import type { Category } from "@/features/categories/lib/categories";
import { SortableHead } from "@/global/components/sortable-head";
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
import { formatDay, formatShortDate } from "@/global/lib/dates";
import type { Sort } from "@/global/lib/sort";
import {
  type DayTotal,
  describeOwnMonth,
  descriptionOf,
  formatAmount,
  formatSpent,
  groupByDay,
  ignoredReasons,
  type SortKey,
  sortColumns,
  type Transaction,
} from "../lib/transactions";
import { CategoryIcon, CategoryLabel } from "./category-label";

interface TransactionListProps {
  transactions: Transaction[];
  dayTotals: DayTotal[];
  sorted: boolean;
  sort: Sort<SortKey> | undefined;
  sortsByCategory: boolean;
  onSort: (key: SortKey) => void;
  overview: AccountsOverview;
  categories: Category[];
  onOpen: (transaction: Transaction) => void;
}

export function TransactionList({
  transactions,
  dayTotals,
  sorted,
  sort,
  sortsByCategory,
  onSort,
  overview,
  categories,
  onOpen,
}: TransactionListProps) {
  const isMobile = useIsMobile();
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
    const list = (items: Transaction[]) => (
      <ul className="overflow-hidden rounded-xl border bg-card">
        {items.map((transaction) => (
          <TransactionRow
            key={transaction.id}
            transaction={transaction}
            category={categoryOf(transaction)}
            accountName={accountName(transaction)}
            showsDate={sorted}
            onOpen={onOpen}
          />
        ))}
      </ul>
    );

    if (sorted) {
      return list(transactions);
    }
    return groupByDay(transactions).map((day) => {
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
          {list(day.transactions)}
        </section>
      );
    });
  }

  const sortableHead = (key: SortKey, className: string) => (
    <SortableHead
      direction={sort?.key === key ? sort.direction : undefined}
      onSort={() => onSort(key)}
      className={className}
    >
      {sortColumns[key].label}
    </SortableHead>
  );
  // The column of the date takes its room from these two below `xl`.
  const categoryWidth = cn("w-36 px-2 lg:px-4 xl:w-48", !sorted && "lg:w-44");
  const accountWidth = cn("w-0 px-0 lg:px-4 xl:w-48", sorted ? "lg:w-32" : "lg:w-40");
  const rows = (items: Transaction[]) =>
    items.map((transaction) => (
      <TableRow
        key={transaction.id}
        className={cn("relative h-12", transaction.ignoredReason && "text-muted-foreground")}
      >
        {sorted && (
          <TableCell className="hidden pr-0 pl-4 text-muted-foreground lg:table-cell">
            <ShortDate date={transaction.date} />
          </TableCell>
        )}
        <TableCell className="px-4">
          <Description transaction={transaction} onOpen={onOpen} showRefund />
          {/* Between `md` and `lg` there is no room for the columns of the date and of the account. */}
          <span className="block truncate text-muted-foreground lg:hidden">
            {sorted && (
              <>
                <ShortDate date={transaction.date} />
                {", "}
              </>
            )}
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
    ));

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {sorted && (
              <TableHead className="hidden w-24 pr-0 pl-4 text-muted-foreground lg:table-cell">
                Data
              </TableHead>
            )}
            {sortableHead("description", "")}
            {sortsByCategory ? (
              sortableHead("category", categoryWidth)
            ) : (
              <TableHead className={cn("text-muted-foreground", categoryWidth)}>
                {sortColumns.category.label}
              </TableHead>
            )}
            {/* Hidden by width, not by display: the `colSpan` of a day would add a column in its place. */}
            {sortableHead("account", cn(accountWidth, "max-lg:[&>button]:hidden"))}
            {sortableHead("amount", "w-32 text-right xl:w-40")}
            <TableHead className="w-10 px-0">
              <span className="sr-only">Abrir</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        {sorted ? (
          <TableBody>{rows(transactions)}</TableBody>
        ) : (
          groupByDay(transactions).map((day) => (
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
              {rows(day.transactions)}
            </TableBody>
          ))
        )}
      </Table>
    </div>
  );
}

interface TransactionRowProps {
  transaction: Transaction;
  category: Category | undefined;
  accountName: string | undefined;
  /** Of a list that is not divided by day. */
  showsDate: boolean;
  onOpen: (transaction: Transaction) => void;
}

/** An item of a list, for where there is no room for the columns of the table. */
export function TransactionRow({
  transaction,
  category,
  accountName,
  showsDate,
  onOpen,
}: TransactionRowProps) {
  return (
    <li
      className={cn(
        "relative flex min-h-16 items-center gap-3 border-t px-4 py-3 text-sm first:border-t-0",
        transaction.ignoredReason && "text-muted-foreground",
      )}
    >
      <CategoryIcon transaction={transaction} category={category} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Description transaction={transaction} onOpen={onOpen} />
        <Details transaction={transaction} category={category} accountName={accountName} />
      </div>
      <div className="flex flex-col items-end gap-0.5">
        <Amount transaction={transaction} />
        {showsDate && <ShortDate date={transaction.date} className="text-muted-foreground" />}
      </div>
    </li>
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
  const ownMonth = describeOwnMonth(transaction);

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
      {ownMonth && (
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <CalendarClock aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">{ownMonth}</span>
        </span>
      )}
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

function ShortDate({ date, className }: { date: string; className?: string }) {
  return (
    <time dateTime={date} className={cn("whitespace-nowrap tabular-nums", className)}>
      {formatShortDate(date)}
    </time>
  );
}
