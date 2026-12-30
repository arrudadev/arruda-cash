import { Link } from "react-router";
import { type AccountsOverview, findAccount, nameOf } from "@/features/accounts/lib/accounts";
import type { Category } from "@/features/categories/lib/categories";
import { TransactionRow } from "@/features/transactions/components/transaction-list";
import type { Transaction } from "@/features/transactions/lib/transactions";
import { buttonVariants } from "@/global/components/ui/button";
import { Card } from "@/global/components/ui/card";
import { formatMonthName } from "@/global/lib/dates";
import { type OverviewType, transactionsPath } from "../lib/overview";

interface BiggestExpensesProps {
  month: string;
  type: OverviewType | undefined;
  transactions: Transaction[];
  categories: Category[];
  accounts: AccountsOverview;
  onOpen: (transaction: Transaction) => void;
}

export function BiggestExpenses({
  month,
  type,
  transactions,
  categories,
  accounts,
  onOpen,
}: BiggestExpensesProps) {
  const accountName = ({ accountId }: Transaction) => {
    const account = findAccount(accounts, accountId);
    return account && nameOf(account);
  };

  return (
    <section aria-label="Maiores gastos" className="min-w-0">
      <Card className="h-full gap-0 py-0">
        <div className="flex items-center justify-between gap-3 border-b py-2 pr-2 pl-4">
          <h2 className="font-heading text-base font-medium">Maiores gastos</h2>
          <Link
            to={transactionsPath({ month, type, sort: "amount", order: "desc" })}
            className={buttonVariants({ variant: "ghost" })}
          >
            Ver todos
          </Link>
        </div>
        {transactions.length ? (
          <ul>
            {transactions.map((transaction) => (
              <TransactionRow
                key={transaction.id}
                transaction={transaction}
                category={categories.find(({ id }) => id === transaction.categoryId)}
                accountName={accountName(transaction)}
                showsDate={false}
                onOpen={onOpen}
              />
            ))}
          </ul>
        ) : (
          <p className="p-4 text-muted-foreground">Nenhum gasto em {formatMonthName(month)}.</p>
        )}
      </Card>
    </section>
  );
}
