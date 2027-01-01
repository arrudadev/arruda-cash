import type { Category } from "@/features/categories/lib/categories";
import { TransactionList } from "@/features/transactions/components/transaction-list";
import type { Transaction } from "@/features/transactions/lib/transactions";
import { plural } from "@/global/lib/plural";
import { useWidth } from "../hooks/use-width";
import { categoryColor, describeBlock, describeEmpty, formatReais, toCents } from "../lib/view";
import type { TransactionsBlock, ViewTransaction } from "../lib/view-data";

// Narrower than this, the table has no room for its columns.
const widthOfTable = 640;

export function TransactionsView({ block }: { block: TransactionsBlock }) {
  const { title, period, filters, sort, totalCount, totalBRL, transactions } = block;
  const [ref, width] = useWidth();
  const description = describeBlock(period, filters, [
    plural(totalCount, "lançamento", "lançamentos"),
    `total de ${formatReais(totalBRL)}`,
  ]);
  const shown = sort === "biggest" ? "os maiores" : "os mais recentes";

  return (
    <section ref={ref} aria-label={title} className="flex flex-col gap-2">
      <div className="px-1">
        <h2 className="font-heading text-base font-medium">{title}</h2>
        <p className="text-muted-foreground">{description}</p>
      </div>
      {transactions.length ? (
        <TransactionList
          transactions={transactions.map(toTransaction)}
          categories={categoriesOf(transactions)}
          accountNameOf={(account) => account}
          compact={width > 0 && width < widthOfTable}
        />
      ) : (
        <p className="rounded-xl border bg-card p-4 text-muted-foreground">
          {describeEmpty(period) ?? "Nenhum lançamento encontrado."}
        </p>
      )}
      {totalCount > transactions.length && (
        <p className="px-1 text-muted-foreground">
          Mostrando {shown}: {transactions.length} de {totalCount}.
        </p>
      )}
    </section>
  );
}

// The list of the app draws its own transactions, so the ones of the view are made into them. The names
// of the category and of the account stand for their IDs, which the view does not have.
function toTransaction(item: ViewTransaction, index: number): Transaction {
  return {
    id: String(index),
    date: item.date,
    description: item.name,
    ownDescription: null,
    ownMonth: item.countsInMonth ?? null,
    amountCents: -toCents(item.amountBRL),
    accountId: item.account,
    installment: item.installment ?? null,
    needsReview: false,
    categoryId: categoryColor(item.category.color) ? item.category.name : null,
    ignoredReason: null,
  };
}

function categoriesOf(transactions: ViewTransaction[]): Category[] {
  return transactions.flatMap(({ category: { name, color } }) => {
    const known = categoryColor(color);
    return known
      ? [{ id: name, name, color: known, commitment: false, transactionCount: 0, ruleCount: 0 }]
      : [];
  });
}
