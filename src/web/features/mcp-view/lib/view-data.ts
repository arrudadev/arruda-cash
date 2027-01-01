/** What `show_view` answers. Amounts are in reais. */
export interface ViewData {
  currentMonth: string;
  title?: string;
  blocks: ViewBlock[];
}

export interface ViewPeriod {
  from: string | null;
  to: string | null;
  monthCount: number;
  includesCurrentMonth: boolean;
  startsAtFirstMonth?: boolean;
  empty?: "no_transaction" | "no_closed_month" | "nothing_in_period";
}

export interface ViewFilters {
  category?: { name: string };
  account?: { name: string };
  type: "all" | "fixed" | "variable";
  search?: string;
}

interface Titled {
  title: string;
  period: ViewPeriod;
}

export interface TotalsBlock extends Titled {
  kind: "totals";
  filters: ViewFilters;
  totalBRL: number;
  monthlyAverageBRL: number | null;
  transactionCount: number;
  previous?: Omit<TotalsBlock, "kind" | "title" | "previous">;
}

export interface SpendingByMonthBlock extends Titled {
  kind: "spending_by_month";
  filters: ViewFilters;
  onlyTheLastMonths?: boolean;
  months: { month: string; totalBRL: number; transactionCount: number }[];
}

export interface CommitmentsByMonthBlock extends Titled {
  kind: "commitments_by_month";
  months: {
    month: string;
    totalBRL: number;
    fixedBillsAndSubscriptionsBRL: number;
    installmentsBRL: number;
  }[];
}

interface GroupAmounts {
  totalBRL: number;
  monthlyAverageBRL: number | null;
  previousTotalBRL?: number;
}

export interface BreakdownGroup extends GroupAmounts {
  id: string;
  name: string;
  color?: string | null;
  accountType?: "checking" | "savings" | "credit_card";
}

export interface BreakdownBlock extends Titled {
  kind: "breakdown";
  by: "category" | "account";
  filters: ViewFilters;
  totalBRL: number;
  previous?: { period: ViewPeriod; totalBRL: number };
  groups: BreakdownGroup[];
  others?: GroupAmounts & { groupCount: number };
}

export interface ViewTransaction {
  date: string;
  countsInMonth?: string;
  name: string;
  /** Positive for an expense, as what was spent. */
  amountBRL: number;
  category: { name: string; color: string | null };
  account: string;
  installment?: { number: number; total: number };
}

export interface TransactionsBlock extends Titled {
  kind: "transactions";
  filters: ViewFilters;
  sort: "newest" | "biggest";
  totalCount: number;
  totalBRL: number;
  transactions: ViewTransaction[];
}

export type ViewBlock =
  TotalsBlock | SpendingByMonthBlock | CommitmentsByMonthBlock | BreakdownBlock | TransactionsBlock;
