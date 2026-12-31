import { cn } from "cn";
import { type ComponentProps, useRef, useState } from "react";
import { Link } from "react-router";
import { type AccountsOverview, findAccount, nameOf } from "@/features/accounts/lib/accounts";
import type { Category } from "@/features/categories/lib/categories";
import { TransactionRow } from "@/features/transactions/components/transaction-list";
import {
  type Opened,
  TransactionPanel,
} from "@/features/transactions/components/transaction-panel";
import { formatSpent, type Transaction } from "@/features/transactions/lib/transactions";
import { LoadError } from "@/global/components/load-error";
import { SidePanel } from "@/global/components/side-panel";
import { Button, buttonVariants } from "@/global/components/ui/button";
import { Skeleton } from "@/global/components/ui/skeleton";
import { Spinner } from "@/global/components/ui/spinner";
import { formatMonthName } from "@/global/lib/dates";
import { plural } from "@/global/lib/plural";
import { useBreakdownTransactions } from "../hooks/use-breakdown-transactions";
import {
  accountName,
  type Breakdown,
  categoryName,
  type ShownOverview,
  spentIn,
  transactionsPath,
} from "../lib/overview";

interface BreakdownPanelProps {
  /** Kept while the panel closes, so that it does not empty on the way out. */
  opened: Breakdown | undefined;
  overview: ShownOverview;
  categories: Category[];
  accounts: AccountsOverview;
  open: boolean;
  onClose: () => void;
  finalFocus: ComponentProps<typeof SidePanel>["finalFocus"];
}

const rowButtons = "li button";

export function BreakdownPanel({
  opened,
  overview,
  categories,
  accounts,
  open,
  onClose,
  finalFocus,
}: BreakdownPanelProps) {
  const { month, type } = overview;
  const [editing, setEditing] = useState<{ opened: Opened; open: boolean }>();
  const list = useRef<HTMLDivElement>(null);
  const row = useRef<{ element: Element | null; position: number }>(null);
  const account = opened && "accountId" in opened ? opened.accountId : undefined;
  const category = opened && "categoryId" in opened ? (opened.categoryId ?? "none") : undefined;
  const transactions = useBreakdownTransactions(
    opened && {
      month,
      ...(type && { type }),
      ...(account && { accountId: account }),
      ...(category && { category }),
    },
    { paused: !open },
  );

  function close() {
    setEditing(undefined);
    onClose();
  }

  // A correction may take the transaction out of the list, and then the row that took its place gets the focus.
  function focusAfterTransaction() {
    if (row.current?.element?.isConnected) {
      return true;
    }
    const rows = list.current?.querySelectorAll<HTMLElement>(rowButtons) ?? [];
    return rows[Math.min(row.current?.position ?? 0, rows.length - 1)] ?? list.current;
  }

  function title() {
    if (!opened) {
      return "";
    }
    return "accountId" in opened
      ? accountName(opened.accountId, accounts)
      : categoryName(opened.categoryId, categories);
  }

  return (
    <SidePanel
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          close();
        }
      }}
      title={title()}
      // In the header, so that the total stays in sight while the list scrolls.
      description={
        opened && (
          <>
            <span className="block text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              {formatSpent(spentIn(overview, opened))}
            </span>
            {type ? "Dia a dia" : "Gastos"} em {formatMonthName(month)}
          </>
        )
      }
      finalFocus={finalFocus}
      onSubmit={close}
      overlay={
        <TransactionPanel
          opened={editing?.opened}
          overview={accounts}
          categories={categories}
          open={!!editing?.open}
          onClose={() => setEditing((current) => current && { ...current, open: false })}
          finalFocus={focusAfterTransaction}
        />
      }
      footer={
        <>
          <Button type="submit" variant="outline">
            Fechar
          </Button>
          <Link
            to={transactionsPath({
              month,
              type,
              ...(account && { account }),
              ...(category && { category }),
            })}
            className={buttonVariants({ variant: "secondary" })}
          >
            Ver em Lançamentos
          </Link>
        </>
      }
    >
      <div ref={list} tabIndex={-1} className="flex shrink-0 flex-col gap-4 outline-none">
        <Transactions
          query={transactions}
          month={month}
          categories={categories}
          accounts={accounts}
          onOpen={(transaction) => {
            const rows = [...(list.current?.querySelectorAll(rowButtons) ?? [])];
            const element = document.activeElement;
            row.current = { element, position: element ? rows.indexOf(element) : 0 };
            setEditing({ opened: { transaction }, open: true });
          }}
        />
      </div>
    </SidePanel>
  );
}

interface TransactionsProps {
  query: ReturnType<typeof useBreakdownTransactions>;
  month: string;
  categories: Category[];
  accounts: AccountsOverview;
  onOpen: (transaction: Transaction) => void;
}

function Transactions({ query, month, categories, accounts, onOpen }: TransactionsProps) {
  const { data, isError, isFetching, isFetchingNextPage, hasNextPage } = query;

  if (!data) {
    return isError ? (
      <LoadError onRetry={() => void query.refetch()} retrying={isFetching} />
    ) : (
      <div role="status" aria-label="Carregando" className="flex flex-col gap-2">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    );
  }

  // Pages are cut by position, so one loaded after new transactions arrived repeats some of the one before.
  const items = data.pages.flatMap((page) => page.items);
  const loaded = [...new Map(items.map((item) => [item.id, item])).values()];
  // The list of the API also has what waits for review, which is not in the total.
  const counted = loaded.filter(({ needsReview }) => !needsReview);
  const waiting = loaded.length - counted.length;
  const refreshing = isFetching && !isFetchingNextPage;
  const accountOf = ({ accountId }: Transaction) => {
    const account = findAccount(accounts, accountId);
    return account && nameOf(account);
  };

  return (
    <>
      {counted.length > 0 ? (
        <ul
          aria-busy={refreshing}
          className={cn(
            "overflow-hidden rounded-xl border bg-card transition-opacity",
            refreshing && "opacity-50",
          )}
        >
          {counted.map((transaction) => (
            <TransactionRow
              key={transaction.id}
              transaction={transaction}
              category={categories.find(({ id }) => id === transaction.categoryId)}
              accountName={accountOf(transaction)}
              showsDate
              onOpen={onOpen}
            />
          ))}
        </ul>
      ) : (
        !hasNextPage && (
          <p className="text-muted-foreground">
            Nada entra nesta soma em {formatMonthName(month)}.
          </p>
        )
      )}
      {/* The pages not loaded yet may have more of them. */}
      {!hasNextPage && waiting > 0 && (
        <p className="text-muted-foreground">
          {plural(waiting, "lançamento", "lançamentos")}{" "}
          {waiting === 1
            ? "não aparece mais no banco e fica"
            : "não aparecem mais no banco e ficam"}{" "}
          fora da soma e desta lista.
        </p>
      )}
      {isError ? (
        <div role="alert" className="flex flex-col items-center gap-2">
          <p className="text-destructive">Não foi possível carregar a lista toda.</p>
          <Button
            variant="outline"
            disabled={isFetching}
            onClick={() =>
              void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())
            }
          >
            Tentar de novo
          </Button>
        </div>
      ) : (
        hasNextPage && (
          <div className="flex flex-col items-center gap-2">
            <p className="text-muted-foreground">
              Mostrando os {counted.length} mais recentes. Há mais.
            </p>
            {/* Asking for more would drop a reload of the pages that are here. */}
            <Button variant="outline" disabled={isFetching} onClick={() => query.fetchNextPage()}>
              {isFetchingNextPage && <Spinner aria-hidden />}
              Carregar mais
            </Button>
          </div>
        )
      )}
    </>
  );
}
