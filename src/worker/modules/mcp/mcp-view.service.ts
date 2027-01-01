import type { CommitmentsService } from "@worker/modules/commitments/commitments.service";
import { addMonths, monthsBetween } from "@worker/modules/transactions/months";
import { ValidationError } from "@worker/platform/http/app-error";
import {
  type McpContext,
  type McpContextDependencies,
  noCategory,
  type SpendingFilters,
  type UserContext,
} from "./mcp.context";
import { type BlockOf, maxRows, type ViewBlock, type ViewQuery } from "./mcp.inputs";
import type { Period, PeriodRequest } from "./mcp.period";

export const maxBars = 12;

const titles = {
  totals: "Total",
  spending_by_month: "Mês a mês",
  commitments_by_month: "Compromissos por mês",
  category: "Por categoria",
  account: "Por conta",
  transactions: "Lançamentos",
};

interface McpViewDependencies extends McpContextDependencies {
  commitments: CommitmentsService;
}

/**
 * What the view of a conversation shows. The model says what each block asks, and every number comes
 * from here.
 */
export class McpViewService {
  constructor(
    private readonly dependencies: McpViewDependencies,
    private readonly context: McpContext,
  ) {}

  async view(userId: string, { title, blocks }: ViewQuery) {
    const user = await this.context.of(userId);
    return {
      currentMonth: user.available.currentMonth,
      ...(title && { title }),
      blocks: await Promise.all(blocks.map((block) => this.block(userId, user, block))),
    };
  }

  private block(userId: string, user: UserContext, block: ViewBlock) {
    switch (block.kind) {
      case "totals":
        return this.totals(userId, user, block);
      case "spending_by_month":
        return this.spendingByMonth(userId, user, block);
      case "commitments_by_month":
        return this.commitmentsByMonth(userId, user, block);
      case "breakdown":
        return this.breakdown(userId, user, block);
      case "transactions":
        return this.transactions(userId, user, block);
    }
  }

  private async totals(userId: string, user: UserContext, block: BlockOf<"totals">) {
    const total = async (query: SpendingFilters) => {
      const { period, filters, rows } = await this.spent(userId, user, query, "month");
      const totalCents = sum(rows.map((row) => row.spentCents));
      return {
        period: describePeriod(period, query),
        filters,
        totalBRL: toReais(totalCents),
        monthlyAverageBRL: average(totalCents, period),
        transactionCount: sum(rows.map((row) => row.count)),
      };
    };
    const [current, previous] = await Promise.all([
      total(block),
      block.compareTo && total(comparedWith(block, block.compareTo)),
    ]);

    return {
      kind: block.kind,
      title: block.title ?? titles.totals,
      ...current,
      ...(previous && { previous }),
    };
  }

  private async spendingByMonth(
    userId: string,
    user: UserContext,
    block: BlockOf<"spending_by_month">,
  ) {
    const { period, request, filters } = this.context.periodOf(user, block, "totals");
    const months = period.months.slice(-maxBars);
    const rows = months.length
      ? await this.dependencies.spending.totals(
          userId,
          { ...request, from: months[0] ?? request.from },
          "month",
        )
      : [];

    return {
      kind: block.kind,
      title: block.title ?? titles.spending_by_month,
      period: describePeriod({ ...period, months }, block),
      filters,
      ...(months.length < period.months.length && { onlyTheLastMonths: true }),
      months: months.map((month) => {
        const row = rows.find(({ key }) => key === month);
        return {
          month,
          totalBRL: toReais(row?.spentCents ?? 0),
          transactionCount: row?.count ?? 0,
        };
      }),
    };
  }

  private async commitmentsByMonth(
    userId: string,
    { available }: UserContext,
    { kind, title, from, to }: BlockOf<"commitments_by_month">,
  ) {
    const { currentMonth, firstMonth } = available;
    const asked = from ?? (to ? addMonths(to, 1 - maxBars) : addMonths(currentMonth, -1));
    const last = to ?? addMonths(asked, maxBars - 1);
    const length = monthsBetween(asked, last) + 1;
    if (length < 1 || length > maxBars) {
      throw new ValidationError([
        { path: "to", message: `Must be from 'from' to ${maxBars - 1} months after` },
      ]);
    }
    // As the overview, whose bars do not go back before the first month.
    const first = firstMonth && asked < firstMonth ? firstMonth : asked;
    const totals =
      first <= last ? await this.dependencies.commitments.totals(userId, first, last) : [];

    return {
      kind,
      title: title ?? titles.commitments_by_month,
      period: {
        from: totals[0]?.month ?? null,
        to: totals.at(-1)?.month ?? null,
        monthCount: totals.length,
        includesCurrentMonth: totals.some(({ month }) => month === currentMonth),
        ...(from && first !== asked && { startsAtFirstMonth: true }),
      },
      estimate: true,
      months: totals.map(({ month, billsCents, installmentsCents }) => ({
        month,
        totalBRL: toReais(billsCents + installmentsCents),
        fixedBillsAndSubscriptionsBRL: toReais(billsCents),
        installmentsBRL: toReais(installmentsCents),
      })),
    };
  }

  private async breakdown(userId: string, user: UserContext, block: BlockOf<"breakdown">) {
    const { by, compareTo } = block;
    const [current, previous] = await Promise.all([
      this.spent(userId, user, block, by),
      compareTo && this.spent(userId, user, comparedWith(block, compareTo), by),
    ]);
    const keys = new Set([...current.rows, ...(previous?.rows ?? [])].map(({ key }) => key));
    const groups = [...keys]
      .map((key) => {
        const row = current.rows.find((candidate) => candidate.key === key);
        return {
          key,
          cents: row?.spentCents ?? 0,
          count: row?.count ?? 0,
          previousCents: previous?.rows.find((candidate) => candidate.key === key)?.spentCents ?? 0,
        };
      })
      .sort(
        (first, second) => second.cents - first.cents || second.previousCents - first.previousCents,
      );
    const totalCents = sum(groups.map(({ cents }) => cents));
    const rest = groups.splice(maxRows);
    const amounts = (cents: number, previousCents: number) => ({
      totalBRL: toReais(cents),
      monthlyAverageBRL: average(cents, current.period),
      ...(previous && { previousTotalBRL: toReais(previousCents) }),
    });
    const groupOf = (key: string | null) => {
      if (by === "account") {
        return { ...user.account(key), accountType: user.accountOf(key)?.type };
      }
      const color = user.categoryOf(key)?.color;
      return { ...(key === null ? noCategory : user.category(key)), color: color ?? null };
    };

    return {
      kind: block.kind,
      by,
      title: block.title ?? titles[by],
      period: describePeriod(current.period, block),
      filters: current.filters,
      totalBRL: toReais(totalCents),
      ...(previous && {
        previous: {
          period: describePeriod(previous.period, block.compareTo ?? {}),
          totalBRL: toReais(sum(previous.rows.map((row) => row.spentCents))),
        },
      }),
      groups: groups.map(({ key, cents, count, previousCents }) => ({
        ...groupOf(key),
        ...amounts(cents, previousCents),
        transactionCount: count,
      })),
      ...(rest.length && {
        others: {
          groupCount: rest.length,
          ...amounts(
            sum(rest.map(({ cents }) => cents)),
            sum(rest.map(({ previousCents }) => previousCents)),
          ),
        },
      }),
    };
  }

  private async transactions(userId: string, user: UserContext, block: BlockOf<"transactions">) {
    const { search, sort = "newest", limit = 10 } = block;
    const { period, request, filters } = this.context.periodOf(user, block, "list");
    const { items, count, spentCents } = period.months.length
      ? await this.dependencies.spending.list(userId, request, {
          search,
          order: sort,
          page: 1,
          pageSize: limit,
        })
      : { items: [], count: 0, spentCents: 0 };

    return {
      kind: block.kind,
      title: block.title ?? titles.transactions,
      period: describePeriod(period, block),
      filters: { ...filters, ...(search && { search }) },
      sort,
      totalCount: count,
      totalBRL: toReais(spentCents),
      transactions: items.map((item) => ({
        date: item.date,
        ...(item.month !== item.date.slice(0, 7) && { countsInMonth: item.month }),
        name: item.ownDescription ?? item.description,
        amountBRL: toReais(-item.amountCents),
        category: {
          name: user.category(item.categoryId).name,
          color: user.categoryOf(item.categoryId)?.color ?? null,
        },
        account: user.account(item.accountId).name,
        ...(item.installment && { installment: item.installment }),
      })),
    };
  }

  private async spent(
    userId: string,
    user: UserContext,
    query: SpendingFilters,
    group: "month" | "category" | "account",
  ) {
    const { period, request, filters } = this.context.periodOf(user, query, "totals");
    const rows = period.months.length
      ? await this.dependencies.spending.totals(userId, request, group)
      : [];
    return { period, filters, rows };
  }
}

function comparedWith(
  { categoryId, accountId, type }: SpendingFilters,
  { from, to = from }: { from: string; to?: string | undefined },
): SpendingFilters {
  return { categoryId, accountId, type, from, to };
}

// The codes in place of the sentences, which are in English and for the model.
function describePeriod(
  { months, includesCurrentMonth, notes, ...rest }: Period,
  asked: PeriodRequest,
) {
  return {
    // A block without anything still says which period it is about.
    from: months[0] ?? asked.from ?? asked.to ?? null,
    to: months.at(-1) ?? asked.to ?? asked.from ?? null,
    monthCount: months.length,
    includesCurrentMonth,
    notes,
    ...rest,
  };
}

function average(cents: number, { months }: Period) {
  return months.length ? toReais(Math.round(cents / months.length)) : null;
}

function toReais(cents: number) {
  return cents / 100;
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}
