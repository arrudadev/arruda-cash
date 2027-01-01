import { cn } from "cn";
import { TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAccounts } from "@/features/accounts/hooks/use-accounts";
import { useImportStart } from "@/features/accounts/hooks/use-import-start";
import {
  type AccountsOverview,
  canStartSync,
  findAccount,
  nameOf,
} from "@/features/accounts/lib/accounts";
import { useCategories } from "@/features/categories/hooks/use-categories";
import type { Category } from "@/features/categories/lib/categories";
import { LastSync } from "@/features/sync/components/last-sync";
import { SyncButton } from "@/features/sync/components/sync-button";
import { useSync } from "@/features/sync/hooks/use-sync";
import { ListToolbar } from "@/global/components/list-toolbar";
import { LoadError } from "@/global/components/load-error";
import { MonthNavigator } from "@/global/components/month-navigator";
import { Notice } from "@/global/components/notice";
import { Page } from "@/global/components/page";
import { Pagination } from "@/global/components/pagination";
import { Badge } from "@/global/components/ui/badge";
import { Button } from "@/global/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/global/components/ui/tabs";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { formatMonthName } from "@/global/lib/dates";
import { pageCount } from "@/global/lib/page-count";
import { plural } from "@/global/lib/plural";
import { Filters } from "../components/filters";
import { FiltersDrawer } from "../components/filters-drawer";
import { FoundSummary } from "../components/found-summary";
import { MonthTotal } from "../components/month-total";
import { NeverImported, NothingFound } from "../components/no-transactions";
import { ReviewPanel } from "../components/review-panel";
import { SyncNotices } from "../components/sync-notices";
import { TransactionList } from "../components/transaction-list";
import { type Opened, TransactionPanel } from "../components/transaction-panel";
import { TransactionsSkeleton } from "../components/transactions-skeleton";
import { type Search, useSearch } from "../hooks/use-search";
import { useTransactions } from "../hooks/use-transactions";
import {
  maxTextLength,
  type NarrowedBy,
  type ReviewReason,
  type Transaction,
  type TransactionResults,
  type View,
} from "../lib/transactions";

export function TransactionsPage() {
  const isMobile = useIsMobile();
  const accounts = useAccounts();
  const categories = useCategories();
  const importStart = useImportStart();
  const sync = useSync();
  const search = useSearch();
  const searchField = useRef<HTMLInputElement>(null);
  const transactions = useTransactions(search.search);
  const { view, month, reviewReason } = search.search;

  const overview = accounts.data;
  const results = transactions.data;
  const neverImported = results?.hasAny === false;
  const queries = [accounts, transactions, categories];
  const failed = queries.some((query) => !query.data && query.isError);

  function clearSearch() {
    search.clearText();
    // The button that was clicked leaves the page with the focus.
    searchField.current?.focus();
  }

  function body() {
    if (overview && results && categories.data) {
      return (
        <Results
          results={results}
          overview={overview}
          categories={categories.data}
          search={search}
          updating={transactions.isPlaceholderData}
          onClearSearch={clearSearch}
        />
      );
    }
    return failed ? (
      <LoadError
        onRetry={() => {
          for (const query of queries) {
            void query.refetch();
          }
        }}
        retrying={queries.some((query) => query.isFetching)}
      />
    ) : (
      <TransactionsSkeleton />
    );
  }

  const monthPicker = (className?: string) =>
    !neverImported && (
      <MonthNavigator
        month={month}
        onChange={search.setMonth}
        firstMonth={importStart.data?.month}
        {...(className && { className })}
      />
    );
  const filters = { search, banks: overview?.banks ?? [], categories: categories.data ?? [] };

  return (
    <Page
      title="Lançamentos"
      actions={
        <>
          {!isMobile && (
            <>
              <LastSync />
              {monthPicker()}
            </>
          )}
          {canStartSync(overview) && <SyncButton label={isMobile ? undefined : "Sincronizar"} />}
        </>
      }
    >
      {isMobile && (
        <>
          {monthPicker("w-full")}
          <LastSync />
        </>
      )}
      {overview && <SyncNotices banks={overview.banks} />}
      {overview && neverImported ? (
        <NeverImported syncing={sync.data?.state === "running"} />
      ) : (
        <Tabs
          value={view}
          onValueChange={(value: View) => search.setView(value)}
          className="flex-1 gap-4 md:gap-6"
        >
          {view === "all" && !!results?.counts.missing && (
            <Notice
              icon={TriangleAlert}
              title={plural(
                results.counts.missing,
                "lançamento não aparece mais no banco",
                "lançamentos não aparecem mais no banco",
              )}
              description={
                results.counts.missing === 1
                  ? "Confira se foi cancelado."
                  : "Confira se foram cancelados."
              }
            >
              <Button variant="outline" onClick={search.showMissing}>
                Revisar
              </Button>
            </Notice>
          )}
          {view !== "review" && !failed && (
            <MonthTotal month={month} summary={results?.monthSummary} />
          )}
          <TabsList className="max-md:w-full">
            <ViewTab view="all" label="Gastos" count={results?.counts.all} />
            <ViewTab view="review" label="A revisar" count={results?.counts.review} />
            <ViewTab view="ignored" label="Ignorados" count={results?.counts.ignored} />
          </TabsList>
          <ListToolbar
            ref={searchField}
            value={search.text}
            onChange={search.setText}
            maxLength={maxTextLength}
            searchLabel="Buscar na descrição"
          >
            {isMobile ? (
              <FiltersDrawer
                {...filters}
                total={transactions.isPlaceholderData ? undefined : results?.total}
              />
            ) : (
              <Filters {...filters} />
            )}
          </ListToolbar>
          <TabsContent value={view} className="flex flex-col gap-4 md:gap-6">
            {view === "review" && (
              <p className="text-sm text-muted-foreground">{describeReview(month, reviewReason)}</p>
            )}
            {body()}
          </TabsContent>
        </Tabs>
      )}
    </Page>
  );
}

function describeReview(month: string, reason: ReviewReason | undefined) {
  const name = formatMonthName(month);
  if (reason === "missing") {
    return "O que o banco deixou de mostrar, de qualquer mês.";
  }
  if (reason === "uncategorized") {
    return `O que conta em ${name} e está sem categoria.`;
  }
  return `Sem categoria em ${name}, e o que o banco deixou de mostrar, de qualquer mês.`;
}

function ViewTab({
  view,
  label,
  count,
}: {
  view: View;
  label: string;
  count?: number | undefined;
}) {
  return (
    <TabsTrigger value={view} className="max-md:gap-1 max-md:px-1">
      {label} {count !== undefined && <Badge variant="secondary">{count}</Badge>}
    </TabsTrigger>
  );
}

interface ResultsProps {
  results: TransactionResults & { narrowedBy: NarrowedBy | undefined };
  overview: AccountsOverview;
  categories: Category[];
  search: Search;
  updating: boolean;
  onClearSearch: () => void;
}

function Results({ results, overview, categories, search, updating, onClearSearch }: ResultsProps) {
  const [reviewing, setReviewing] = useState<{ transaction: Transaction; open: boolean }>();
  const [editing, setEditing] = useState<{ opened: Opened; open: boolean }>();
  const { items, total, found, narrowedBy } = results;
  const { view, page, pageSize, sort } = search.search;
  const lastPage = pageCount(total, pageSize);
  const isPastTheEnd = !updating && page > lastPage;

  // The last page empties when its only transaction is removed.
  useEffect(() => {
    if (isPastTheEnd) {
      search.setPage(lastPage, { replace: true });
    }
  });

  return (
    <>
      <div
        aria-busy={updating || isPastTheEnd}
        className={cn(
          "flex flex-col gap-4 transition-opacity md:gap-6",
          (updating || isPastTheEnd) && "opacity-50",
        )}
      >
        {total > 0 && (
          <>
            {narrowedBy && <FoundSummary by={narrowedBy} total={total} found={found} />}
            <TransactionList
              transactions={items}
              sort={sort}
              sortsByCategory={view !== "ignored"}
              onSort={search.toggleSort}
              accountNameOf={(accountId) => {
                const account = findAccount(overview, accountId);
                return account && nameOf(account);
              }}
              categories={categories}
              onOpen={(transaction) =>
                // What is in review is kept or removed before it can be corrected.
                transaction.needsReview
                  ? setReviewing({ transaction, open: true })
                  : setEditing({ opened: { transaction }, open: true })
              }
            />
            <Pagination
              page={Math.min(page, lastPage)}
              pageSize={pageSize}
              total={total}
              noun={["lançamento", "lançamentos"]}
              onChange={search.setPage}
              onPageSizeChange={search.setPageSize}
            />
          </>
        )}
        {!total &&
          (updating ? (
            <TransactionsSkeleton />
          ) : (
            <NothingFound
              search={search}
              ignored={results.counts.ignored}
              onClearSearch={onClearSearch}
            />
          ))}
      </div>
      <ReviewPanel
        transaction={reviewing?.transaction}
        overview={overview}
        open={!!reviewing?.open}
        onClose={() => setReviewing((current) => current && { ...current, open: false })}
      />
      <TransactionPanel
        opened={editing?.opened}
        overview={overview}
        categories={categories}
        open={!!editing?.open}
        onClose={() => setEditing((current) => current && { ...current, open: false })}
      />
    </>
  );
}
