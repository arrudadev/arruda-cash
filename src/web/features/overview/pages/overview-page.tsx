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
  type CommitmentGroup,
  describeSums,
  groupRows,
  type ShownMonth,
  sumOf,
} from "@/features/commitments/lib/commitments";
import { LastSync } from "@/features/sync/components/last-sync";
import { SyncButton } from "@/features/sync/components/sync-button";
import { useSync } from "@/features/sync/hooks/use-sync";
import { SyncNotices } from "@/features/transactions/components/sync-notices";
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
  type AccountKind,
  type Breakdown,
  categoryRows,
  describeComparison,
  filteredTitle,
  type HistoryView,
  hasPreviousMonth,
  type OverviewType,
  type ShownOverview,
  spentTitle,
  transactionsPath,
} from "../lib/overview";

const typeOptions: { value: OverviewType | "all"; label: string }[] = [
  { value: "all", label: "Tudo" },
  { value: "commitments", label: "Fixos" },
  { value: "everyday", label: "Variáveis" },
];

const nothingOfType = {
  commitments: {
    title: "Nenhum gasto fixo",
    description: "O que conta nesse mês é variável.",
  },
  everyday: {
    title: "Nenhum gasto variável",
    description: "O que conta nesse mês é compromisso ou parcela.",
  },
};

export function OverviewPage() {
  const isMobile = useIsMobile();
  const { month, type, setMonth, setType } = useMonthAndType();
  const overview = useOverview(month, type);
  const commitments = useCommitments(month);
  const categories = useCategories();
  const accounts = useAccounts();
  const importStart = useImportStart();
  const sync = useSync();
  // Here, so that they stay when the month changes.
  const [accountKind, setAccountKind] = useState<AccountKind>("all");
  const [historyView, setHistoryView] = useState<HistoryView>("spent");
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
          accountKind={accountKind}
          onAccountKindChange={setAccountKind}
          historyView={historyView}
          onHistoryViewChange={setHistoryView}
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

  const typeFilter = (className?: string) =>
    !neverImported && (
      <ChoiceField
        hideLabel
        label="O que mostrar"
        {...(className && { className })}
        value={type ?? "all"}
        options={typeOptions}
        onChange={(value) => setType(value === "all" ? undefined : value)}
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
              {!neverImported && (
                // Without room for all in one line, the two move together to their own, and the
                // filter goes below the month when they do not fit side by side.
                <div className="flex flex-wrap-reverse justify-end gap-2 max-xl:order-last max-xl:basis-full">
                  {typeFilter("w-52")}
                  {monthPicker()}
                </div>
              )}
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
          {typeFilter()}
          <LastSync />
        </>
      )}
      {accounts.data && <SyncNotices banks={accounts.data.banks} />}
      {body()}
    </Page>
  );
}

function committedIn(month: string, groups: CommitmentGroup[]) {
  const sumWhere = (installments: boolean) =>
    sumOf(
      groups.filter(({ key }) => (key === "installments") === installments).flatMap((g) => g.rows),
    );
  return { month, billsCents: sumWhere(false), installmentsCents: sumWhere(true) };
}

interface ResultsProps {
  overview: ShownOverview;
  commitments: ShownMonth;
  categories: Category[];
  accounts: AccountsOverview;
  updating: boolean;
  /** May differ from the type of what is shown, while the chosen one loads. */
  chosenType: OverviewType | undefined;
  accountKind: AccountKind;
  onAccountKindChange: (kind: AccountKind) => void;
  historyView: HistoryView;
  onHistoryViewChange: (view: HistoryView) => void;
}

function Results({
  overview,
  commitments,
  categories,
  accounts,
  updating,
  chosenType,
  accountKind,
  onAccountKindChange,
  historyView,
  onHistoryViewChange,
}: ResultsProps) {
  const { month, type, count, uncategorized, review } = overview;
  const totals = type ? overview[type] : overview;
  const groups = groupRows(commitments);
  const [browsing, setBrowsing] = useState<{ opened: Breakdown; open: boolean }>();
  const results = useRef<HTMLDivElement>(null);
  const row = useRef<Element | null>(null);

  function browse(opened: Breakdown) {
    row.current = document.activeElement;
    setBrowsing({ opened, open: true });
  }

  const split = type
    ? `De ${formatSpent(overview.spentCents)} gastos no mês.`
    : `Fixos ${formatSpent(overview.commitments.spentCents)} · Variáveis ${formatSpent(overview.everyday.spentCents)}`;

  function panels() {
    if (!count) {
      return (
        <EmptyPage
          icon={ArrowLeftRight}
          title={`Nenhum lançamento em ${formatMonth(month)}`}
          description="Escolha outro mês para ver os gastos dele."
        />
      );
    }
    if (type && !totals.count) {
      return (
        <EmptyPage
          icon={ArrowLeftRight}
          title={`${nothingOfType[type].title} em ${formatMonth(month)}`}
          description={nothingOfType[type].description}
        />
      );
    }
    return (
      <>
        <AccountBreakdown
          title={filteredTitle("Contas e cartões", type)}
          month={month}
          totals={overview.accounts}
          accounts={accounts}
          kind={accountKind}
          onKindChange={onAccountKindChange}
          onOpen={browse}
        />
        <CategoryBreakdown
          title={filteredTitle("Por categoria", type)}
          month={month}
          rows={categoryRows(overview.categories, categories)}
          compared={hasPreviousMonth(overview)}
          onOpen={browse}
        />
      </>
    );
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
          <div className="grid gap-4 lg:gap-6 @lg:grid-cols-2">
            <TotalCard
              main
              to={transactionsPath({ month, type })}
              title={`${spentTitle(type)} em ${formatMonthName(month)}`}
              total={formatSpent(totals.spentCents)}
              details={[describeComparison({ month, ...totals }), split]}
            />
            <TotalCard
              to={`/commitments?month=${commitments.month}`}
              title={`Comprometido em ${formatMonthName(commitments.month)}`}
              total={money.format(sumOf(groups.flatMap(({ rows }) => rows)) / 100)}
              details={[describeSums(groups)]}
            />
          </div>
        </div>
        {count > 0 && <PendingNotice month={month} uncategorized={uncategorized} review={review} />}
        {panels()}
        <MonthlyHistory
          view={historyView}
          onViewChange={onHistoryViewChange}
          month={month}
          months={overview.months}
          totals={totals}
          type={type}
          chosenType={chosenType}
          importStart={overview.importStart}
          committed={commitments.month === month ? committedIn(month, groups) : undefined}
        />
      </div>
      {/* Outside of the panels, which go away when the only transaction of the month stops counting. */}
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
    </>
  );
}
