import { cn } from "cn";
import { ArrowLeftRight } from "lucide-react";
import { useRef, useState } from "react";
import { useAccounts } from "@/features/accounts/hooks/use-accounts";
import { useImportStart } from "@/features/accounts/hooks/use-import-start";
import { type AccountsOverview, canStartSync } from "@/features/accounts/lib/accounts";
import { useCategories } from "@/features/categories/hooks/use-categories";
import type { Category } from "@/features/categories/lib/categories";
import { useCommitments } from "@/features/commitments/hooks/use-commitments";
import {
  describeSums,
  groupRows,
  type ShownMonth,
  sumOf,
} from "@/features/commitments/lib/commitments";
import { LastSync } from "@/features/sync/components/last-sync";
import { SyncButton } from "@/features/sync/components/sync-button";
import { useSync } from "@/features/sync/hooks/use-sync";
import { SyncNotices } from "@/features/transactions/components/sync-notices";
import {
  type Opened,
  TransactionPanel,
} from "@/features/transactions/components/transaction-panel";
import { formatSpent } from "@/features/transactions/lib/transactions";
import { ChoiceField } from "@/global/components/choice-field";
import { EmptyPage } from "@/global/components/empty-page";
import { LoadError } from "@/global/components/load-error";
import { MonthNavigator } from "@/global/components/month-navigator";
import { Page } from "@/global/components/page";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { formatMonth, formatMonthName } from "@/global/lib/dates";
import { money } from "@/global/lib/money";
import { AccountBreakdown } from "../components/account-breakdown";
import { BiggestExpenses } from "../components/biggest-expenses";
import { BreakdownPanel } from "../components/breakdown-panel";
import { CategoryBreakdown } from "../components/category-breakdown";
import { Invitation } from "../components/invitation";
import { MonthlyHistory } from "../components/monthly-history";
import { OverviewSkeleton } from "../components/overview-skeleton";
import { PendingNotice } from "../components/pending-notice";
import { TotalCard } from "../components/total-card";
import { useMonthAndType } from "../hooks/use-month-and-type";
import { useOverview } from "../hooks/use-overview";
import {
  accountGroups,
  type Breakdown,
  categoryRows,
  describeComparison,
  type OverviewType,
  type ShownOverview,
  transactionsPath,
} from "../lib/overview";

export function OverviewPage() {
  const isMobile = useIsMobile();
  const { month, type, setMonth, setType } = useMonthAndType();
  const overview = useOverview(month, type);
  const commitments = useCommitments(month);
  const categories = useCategories();
  const accounts = useAccounts();
  const importStart = useImportStart();
  const sync = useSync();
  const neverImported = overview.data?.hasAny === false;

  const queries = [overview, commitments, categories, accounts];
  const failed = queries.some((query) => !query.data && query.isError);

  function body() {
    // Before anything else is looked at, so that who has nothing yet never sees an error of it.
    if (neverImported) {
      return <Invitation syncing={sync.data?.state === "running"} />;
    }
    if (overview.data && commitments.data && categories.data && accounts.data) {
      return (
        <Results
          overview={overview.data}
          commitments={commitments.data}
          categories={categories.data}
          accounts={accounts.data}
          updating={overview.isPlaceholderData || commitments.isPlaceholderData}
          chosenType={type}
          onTypeChange={setType}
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
      <OverviewSkeleton />
    );
  }

  const monthPicker = (className?: string) =>
    !neverImported && (
      <MonthNavigator
        month={month}
        onChange={setMonth}
        firstMonth={importStart.data?.month}
        {...(className && { className })}
      />
    );

  return (
    <Page
      title="Visão geral"
      actions={
        <>
          {!isMobile && (
            <>
              <LastSync />
              {monthPicker()}
            </>
          )}
          {canStartSync(accounts.data) && (
            <SyncButton label={isMobile ? undefined : "Sincronizar"} />
          )}
        </>
      }
    >
      {isMobile && (
        <>
          {monthPicker("w-full")}
          <LastSync />
        </>
      )}
      {accounts.data && <SyncNotices banks={accounts.data.banks} />}
      {body()}
    </Page>
  );
}

interface ResultsProps {
  overview: ShownOverview;
  commitments: ShownMonth;
  categories: Category[];
  accounts: AccountsOverview;
  updating: boolean;
  /** May differ from the type of what is shown, while the chosen one loads. */
  chosenType: OverviewType | undefined;
  onTypeChange: (type: OverviewType | undefined) => void;
}

function Results({
  overview,
  commitments,
  categories,
  accounts,
  updating,
  chosenType,
  onTypeChange,
}: ResultsProps) {
  const { month, type, count, uncategorized, review, everyday } = overview;
  const groups = groupRows(commitments);
  const [editing, setEditing] = useState<{ opened: Opened; open: boolean }>();
  const [browsing, setBrowsing] = useState<{ opened: Breakdown; open: boolean }>();
  const results = useRef<HTMLDivElement>(null);
  const row = useRef<Element | null>(null);

  function browse(opened: Breakdown) {
    row.current = document.activeElement;
    setBrowsing({ opened, open: true });
  }

  return (
    <>
      <div
        ref={results}
        tabIndex={-1}
        aria-busy={updating}
        className={cn(
          "flex flex-col gap-4 transition-opacity outline-none md:gap-6",
          updating && "opacity-50",
        )}
      >
        <div className="@container">
          <div className="grid gap-4 lg:gap-6 @lg:grid-cols-2 @3xl:grid-cols-3">
            <TotalCard
              main
              className="@lg:col-span-2 @3xl:col-span-1"
              to={transactionsPath({ month })}
              title={`Gastos em ${formatMonthName(month)}`}
              total={formatSpent(overview.spentCents)}
              detail={describeComparison(overview)}
            />
            <TotalCard
              to={transactionsPath({ month, type: "everyday" })}
              title={`Dia a dia em ${formatMonthName(month)}`}
              total={formatSpent(everyday.spentCents)}
              detail={describeComparison({ month, ...everyday })}
            />
            <TotalCard
              to={`/commitments?month=${commitments.month}`}
              title={`Comprometido em ${formatMonthName(commitments.month)}`}
              total={money.format(sumOf(groups.flatMap(({ rows }) => rows)) / 100)}
              detail={describeSums(groups)}
            />
          </div>
        </div>
        {count > 0 ? (
          <>
            <PendingNotice month={month} uncategorized={uncategorized} review={review} />
            <ChoiceField
              hideLabel
              label="O que mostrar"
              className="md:w-64"
              value={chosenType ?? "all"}
              options={[
                { value: "all", label: "Tudo" },
                { value: "everyday", label: "Dia a dia" },
              ]}
              onChange={(value) => onTypeChange(value === "all" ? undefined : value)}
            />
            {type && !everyday.count ? (
              <EmptyPage
                icon={ArrowLeftRight}
                title={`Nada do dia a dia em ${formatMonth(month)}`}
                description="O que conta nesse mês é compromisso ou parcela."
              />
            ) : (
              <>
                <CategoryBreakdown
                  month={month}
                  rows={categoryRows(overview.categories, categories)}
                  onOpen={browse}
                />
                <MonthlyHistory month={month} type={chosenType} months={overview.months} />
                {/* Side by side only with room for the names, which the screen does not tell, because of the sidebar. */}
                <div className="@container">
                  <div className="grid grid-cols-1 gap-4 lg:gap-6 @2xl:grid-cols-2">
                    <AccountBreakdown
                      groups={accountGroups(overview.accounts, accounts)}
                      onOpen={browse}
                    />
                    <BiggestExpenses
                      month={month}
                      type={type}
                      transactions={overview.biggest}
                      categories={categories}
                      accounts={accounts}
                      onOpen={(transaction) => setEditing({ opened: { transaction }, open: true })}
                    />
                  </div>
                </div>
              </>
            )}
          </>
        ) : (
          <EmptyPage
            icon={ArrowLeftRight}
            title={`Nenhum lançamento em ${formatMonth(month)}`}
            description="Escolha outro mês para ver os gastos dele."
          />
        )}
      </div>
      {/* Both outside of the panels, which go away when the only transaction of the month stops counting. */}
      <BreakdownPanel
        opened={browsing?.opened}
        overview={overview}
        categories={categories}
        accounts={accounts}
        open={!!browsing?.open}
        onClose={() => setBrowsing((current) => current && { ...current, open: false })}
        // A correction may take its row away.
        finalFocus={() => row.current?.isConnected || results.current}
      />
      <TransactionPanel
        opened={editing?.opened}
        overview={accounts}
        categories={categories}
        open={!!editing?.open}
        onClose={() => setEditing((current) => current && { ...current, open: false })}
      />
    </>
  );
}
