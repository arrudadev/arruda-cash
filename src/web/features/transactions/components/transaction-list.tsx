import { cn } from "cn";
import { CalendarClock, ChevronRight, TriangleAlert } from "lucide-react";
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
import { formatShortDate } from "@/global/lib/dates";
import type { Sort, SortOption } from "@/global/lib/sort";
import {
  describeOwnMonth,
  descriptionOf,
  formatAmount,
  ignoredReasons,
  type SortKey,
  sortColumns,
  type Transaction,
} from "../lib/transactions";
import { CategoryIcon, CategoryLabel } from "./category-label";

interface TransactionListProps {
  transactions: Transaction[];
  sort?: Sort<SortKey> | undefined;
  sortsByCategory?: boolean;
  /** Without it the headers of the columns do nothing. */
  onSort?: (key: SortKey) => void;
  accountNameOf: (accountId: string) => string | undefined;
  categories: Category[];
  /** Without it the list is only read. */
  onOpen?: (transaction: Transaction) => void;
  /** Whether the rows are drawn without columns. Default: on mobile. */
  compact?: boolean | undefined;
}

export function TransactionList({
  transactions,
  sort,
  sortsByCategory,
  onSort,
  accountNameOf,
  categories,
  onOpen,
  compact,
}: TransactionListProps) {
  const isMobile = useIsMobile();
  const accountName = ({ accountId }: Transaction) => accountNameOf(accountId);
  const categoryOf = ({ categoryId }: Transaction) =>
    categories.find(({ id }) => id === categoryId);

  if (compact ?? isMobile) {
    return (
      <ul className="overflow-hidden rounded-xl border bg-card">
        {transactions.map((transaction) => (
          <TransactionRow
            key={transaction.id}
            transaction={transaction}
            category={categoryOf(transaction)}
            accountName={accountName(transaction)}
            onOpen={onOpen}
          />
        ))}
      </ul>
    );
  }

  const sortableHead = (key: SortKey, className: string) => {
    const { label, defaultDirection }: SortOption = sortColumns[key];
    const chosen = sort?.key === key ? sort.direction : undefined;

    if (!onSort) {
      return <TableHead className={cn("px-4 text-muted-foreground", className)}>{label}</TableHead>;
    }
    return (
      <SortableHead
        direction={sort ? chosen : defaultDirection}
        onSort={() => onSort(key)}
        className={className}
      >
        {label}
      </SortableHead>
    );
  };
  const categoryWidth = "w-36 px-2 xl:w-48 xl:px-4";

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table className="table-fixed">
        <TableHeader>
          {/* Between `md` and `lg` there is no room for the columns of the date and of the account. */}
          <TableRow className="hover:bg-transparent">
            {sortableHead("date", "hidden w-24 pr-0 lg:table-cell")}
            {sortableHead("description", "")}
            {sortsByCategory ? (
              sortableHead("category", categoryWidth)
            ) : (
              <TableHead className={cn("text-muted-foreground", categoryWidth)}>
                {sortColumns.category.label}
              </TableHead>
            )}
            {sortableHead("account", "hidden w-32 lg:table-cell xl:w-48")}
            {sortableHead("amount", "w-32 text-right xl:w-40")}
            {onOpen && (
              <TableHead className="w-10 px-0">
                <span className="sr-only">Abrir</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {transactions.map((transaction) => (
            <TableRow
              key={transaction.id}
              className={cn("relative h-12", transaction.ignoredReason && "text-muted-foreground")}
            >
              <TableCell className="hidden pr-0 pl-4 text-muted-foreground lg:table-cell">
                <ShortDate date={transaction.date} />
              </TableCell>
              <TableCell className="px-4">
                <Description transaction={transaction} onOpen={onOpen} showRefund />
                <span className="block truncate text-muted-foreground lg:hidden">
                  <ShortDate date={transaction.date} />
                  {", "}
                  {accountName(transaction)}
                </span>
              </TableCell>
              <TableCell className="px-2 xl:px-4">
                <CategoryLabel transaction={transaction} category={categoryOf(transaction)} />
              </TableCell>
              <TableCell className="hidden text-muted-foreground lg:table-cell lg:px-4">
                <span className="block truncate">{accountName(transaction)}</span>
              </TableCell>
              <TableCell className="px-4 text-right">
                <Amount transaction={transaction} />
              </TableCell>
              {onOpen && (
                <TableCell className="px-0">
                  <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

interface TransactionRowProps {
  transaction: Transaction;
  category: Category | undefined;
  accountName: string | undefined;
  onOpen?: ((transaction: Transaction) => void) | undefined;
}

/** An item of a list, for where there is no room for the columns of the table. */
export function TransactionRow({
  transaction,
  category,
  accountName,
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
      <Amount transaction={transaction} />
    </li>
  );
}

interface DescriptionProps {
  transaction: Transaction;
  onOpen?: ((transaction: Transaction) => void) | undefined;
  /** On mobile, the line under the description tells it. */
  showRefund?: boolean;
}

function Description({ transaction, onOpen, showRefund }: DescriptionProps) {
  const { installment, amountCents, needsReview } = transaction;
  const ownMonth = describeOwnMonth(transaction);

  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <div className="flex min-w-0 items-center gap-x-2 gap-y-1 md:max-xl:flex-wrap">
        {onOpen ? (
          // Its `after` covers the whole row.
          <button
            type="button"
            onClick={() => onOpen(transaction)}
            className="truncate text-left font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
          >
            {descriptionOf(transaction)}
          </button>
        ) : (
          <span className="truncate font-medium">{descriptionOf(transaction)}</span>
        )}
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
          {ownMonth}
        </span>
      )}
      {needsReview && (
        <span className="flex items-center gap-1.5 text-destructive">
          <TriangleAlert aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate md:max-xl:whitespace-normal">Não aparece mais no banco</span>
        </span>
      )}
    </div>
  );
}

type DetailsProps = Omit<TransactionRowProps, "onOpen">;

function Details({ transaction, category, accountName }: DetailsProps) {
  const { date, ignoredReason, amountCents } = transaction;
  const refund = amountCents > 0;
  const details = ignoredReason
    ? [ignoredReasons[ignoredReason], accountName]
    : [category?.name, refund ? "estorno" : accountName];

  return (
    <span className="truncate text-muted-foreground">
      <ShortDate date={date} />
      {", "}
      {ignoredReason || category ? (
        details.filter(Boolean).join(", ")
      ) : (
        <span className="text-warning">Sem categoria{refund && ", estorno"}</span>
      )}
    </span>
  );
}

function Amount({ transaction }: { transaction: Transaction }) {
  return (
    <span className="font-medium whitespace-nowrap tabular-nums">
      {formatAmount(transaction.amountCents)}
    </span>
  );
}

function ShortDate({ date }: { date: string }) {
  return (
    <time dateTime={date} className="whitespace-nowrap tabular-nums">
      {formatShortDate(date)}
    </time>
  );
}
