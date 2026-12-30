import { cn } from "cn";
import { ArrowLeftRight } from "lucide-react";
import { useState } from "react";
import { useAccounts } from "@/features/accounts/hooks/use-accounts";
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
import { EmptyPage } from "@/global/components/empty-page";
import { LoadError } from "@/global/components/load-error";
import { MonthPicker } from "@/global/components/month-picker";
import { Page } from "@/global/components/page";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { formatMonth, formatMonthName } from "@/global/lib/dates";
import { money } from "@/global/lib/money";
import { AccountBreakdown } from "../components/account-breakdown";
import { BiggestExpenses } from "../components/biggest-expenses";
import { CategoryBreakdown } from "../components/category-breakdown";
import { Invitation } from "../components/invitation";
import { MonthlyHistory } from "../components/monthly-history";
import { OverviewSkeleton } from "../components/overview-skeleton";
import { PendingNotice } from "../components/pending-notice";
import { TotalCard } from "../components/total-card";
import { useMonth } from "../hooks/use-month";
import { useOverview } from "../hooks/use-overview";
import {
  accountGroups,
  categoryRows,
  describeComparison,
  type ShownOverview,
  transactionsPath,
} from "../lib/overview";

export function OverviewPage() {
  const isMobile = useIsMobile();
  const { month, setMonth } = useMonth();
  const overview = useOverview(month);
  const commitments = useCommitments(month);
  const categories = useCategories();
  const accounts = useAccounts();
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
      <MonthPicker month={month} onChange={setMonth} {...(className && { className })} />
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
}

function Results({ overview, commitments, categories, accounts, updating }: ResultsProps) {
  const { month, count, uncategorized, review } = overview;
  const groups = groupRows(commitments);
  const [editing, setEditing] = useState<{ opened: Opened; open: boolean }>();

  return (
    <>
      <div
        aria-busy={updating}
        className={cn("flex flex-col gap-4 transition-opacity md:gap-6", updating && "opacity-50")}
      >
        <div className="grid gap-4 md:grid-cols-2 lg:gap-6">
          <TotalCard
            to={transactionsPath({ month })}
            title={`Gastos em ${formatMonthName(month)}`}
            total={formatSpent(overview.spentCents)}
            detail={describeComparison(overview)}
          />
          <TotalCard
            to={`/commitments?month=${commitments.month}`}
            title={`Comprometido em ${formatMonthName(commitments.month)}`}
            total={money.format(sumOf(groups.flatMap(({ rows }) => rows)) / 100)}
            detail={describeSums(groups)}
          />
        </div>
        {count > 0 ? (
          <>
            <PendingNotice month={month} uncategorized={uncategorized} review={review} />
            <CategoryBreakdown month={month} rows={categoryRows(overview.categories, categories)} />
            <MonthlyHistory month={month} months={overview.months} />
            {/* Side by side only with room for the names, which the screen does not tell, because of the sidebar. */}
            <div className="@container">
              <div className="grid grid-cols-1 gap-4 lg:gap-6 @2xl:grid-cols-2">
                <AccountBreakdown
                  month={month}
                  groups={accountGroups(overview.accounts, accounts)}
                />
                <BiggestExpenses
                  month={month}
                  transactions={overview.biggest}
                  categories={categories}
                  accounts={accounts}
                  onOpen={(transaction) => setEditing({ opened: { transaction }, open: true })}
                />
              </div>
            </div>
          </>
        ) : (
          <EmptyPage
            icon={ArrowLeftRight}
            title={`Nenhum lançamento em ${formatMonth(month)}`}
            description="Escolha outro mês para ver os gastos dele."
          />
        )}
      </div>
      {/* Outside of the panels, which go away when the only transaction of the month stops counting. */}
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
