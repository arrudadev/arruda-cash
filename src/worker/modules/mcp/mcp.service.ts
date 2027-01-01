import type { CommitmentsService } from "@worker/modules/commitments/commitments.service";
import { addMonths, monthsBetween } from "@worker/modules/transactions/months";
import { ValidationError } from "@worker/platform/http/app-error";
import {
  type McpContext,
  type McpContextDependencies,
  noCategory,
  type SpendingFilters,
} from "./mcp.context";
import type { Period } from "./mcp.period";

export type Grouping = "none" | "month" | "category" | "account" | "type";

export interface SpendingQuery extends SpendingFilters {
  groupBy?: Grouping | undefined;
}

export interface TransactionsQuery extends SpendingFilters {
  search?: string | undefined;
  sort?: "newest" | "biggest" | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export interface CommitmentsQuery {
  from?: string | undefined;
  to?: string | undefined;
}

export const maxCommitmentMonths = 12;

const typeNames = { fixed: "Fixos", variable: "Variáveis" } as const;

interface McpDependencies extends McpContextDependencies {
  commitments: CommitmentsService;
}

/** What the tools answer, with names in place of IDs and amounts in reais. */
export class McpService {
  constructor(
    private readonly dependencies: McpDependencies,
    private readonly context: McpContext,
  ) {}

  async categoriesAndAccounts(userId: string) {
    const { categories, accounts, available } = await this.context.of(userId);
    return {
      categories: [
        ...categories.map(({ id, name, commitment }) => ({ id, name, isFixed: commitment })),
        { ...noCategory, isFixed: false },
      ],
      accounts,
      months: {
        first: available.firstMonth ?? null,
        current: available.currentMonth,
        lastClosed: addMonths(available.currentMonth, -1),
      },
    };
  }

  async spending(userId: string, query: SpendingQuery) {
    const { groupBy = "none" } = query;
    const user = await this.context.of(userId);
    const context = this.context.periodOf(user, query, "totals");
    const { period } = context;
    const { months } = period;
    const average = (cents: number) => toReais(Math.round(cents / months.length));
    const answer = (totalCents: number, count: number, groups?: object[]) => ({
      period: describePeriod(period),
      filters: context.filters,
      totalBRL: toReais(totalCents),
      monthlyAverageBRL: months.length ? average(totalCents) : null,
      transactionCount: count,
      ...(groups && { groups }),
    });

    if (!months.length) {
      return answer(0, 0, groupBy === "none" ? undefined : []);
    }

    if (groupBy === "type") {
      const totals = await this.dependencies.spending.totalsByType(userId, context.request);
      const groups = (["fixed", "variable"] as const)
        .filter((type) => !context.request.type || context.request.type === type)
        .map((type) => ({
          id: type,
          name: typeNames[type],
          totalBRL: toReais(totals[`${type}Cents`]),
          monthlyAverageBRL: average(totals[`${type}Cents`]),
          transactionCount: totals[`${type}Count`],
        }));
      return answer(
        totals.fixedCents + totals.variableCents,
        totals.fixedCount + totals.variableCount,
        groups,
      );
    }

    const rows = await this.dependencies.spending.totals(
      userId,
      context.request,
      groupBy === "none" ? "month" : groupBy,
    );
    const totalCents = sum(rows.map((row) => row.spentCents));
    const count = sum(rows.map((row) => row.count));

    switch (groupBy) {
      case "none":
        return answer(totalCents, count);
      case "month":
        return answer(
          totalCents,
          count,
          months.map((month) => {
            const row = rows.find(({ key }) => key === month);
            return {
              month,
              totalBRL: toReais(row?.spentCents ?? 0),
              transactionCount: row?.count ?? 0,
            };
          }),
        );
      default: {
        const nameOf = groupBy === "category" ? user.category : user.account;
        return answer(
          totalCents,
          count,
          rows
            .sort((first, second) => second.spentCents - first.spentCents)
            .map((row) => ({
              ...nameOf(row.key),
              totalBRL: toReais(row.spentCents),
              monthlyAverageBRL: average(row.spentCents),
              transactionCount: row.count,
            })),
        );
      }
    }
  }

  async transactions(userId: string, query: TransactionsQuery) {
    const { search, sort = "newest", page = 1, pageSize = 50 } = query;
    const user = await this.context.of(userId);
    const context = this.context.periodOf(user, query, "list");
    const { period } = context;
    const { items, count, spentCents } = period.months.length
      ? await this.dependencies.spending.list(userId, context.request, {
          search,
          order: sort,
          page,
          pageSize,
        })
      : { items: [], count: 0, spentCents: 0 };

    return {
      period: describePeriod(period),
      filters: { ...context.filters, ...(search && { search }) },
      page,
      totalPages: Math.ceil(count / pageSize),
      totalCount: count,
      totalBRL: toReais(spentCents),
      transactions: items.map((item) => ({
        date: item.date,
        ...(item.month !== item.date.slice(0, 7) && { countsInMonth: item.month }),
        name: item.ownDescription ?? item.description,
        ...(item.ownDescription && { bankDescription: item.description }),
        amountBRL: toReais(-item.amountCents),
        type: item.type,
        category: user.category(item.categoryId),
        account: user.account(item.accountId),
        ...(item.installment && {
          installment: `${item.installment.number}/${item.installment.total}`,
        }),
      })),
    };
  }

  async commitments(userId: string, { from, to }: CommitmentsQuery) {
    const currentMonth = this.dependencies.currentMonth();
    const first = from ?? (to && to < currentMonth ? to : currentMonth);
    const last = to ?? first;
    const length = monthsBetween(first, last) + 1;
    if (length < 1 || length > maxCommitmentMonths) {
      throw new ValidationError([
        { path: "to", message: `Must be from 'from' to ${maxCommitmentMonths - 1} months after` },
      ]);
    }
    const months = Array.from({ length }, (_, index) => addMonths(first, index));
    const [byMonth, user] = await Promise.all([
      this.dependencies.commitments.listByMonths(userId, months as [string, ...string[]]),
      this.context.of(userId),
    ]);

    return {
      months: byMonth.map(({ month, items, installments }) => {
        const typed = sum(items.map(({ amountCents }) => amountCents));
        const parcels = sum(installments.map(({ amountCents }) => -amountCents));
        return {
          month,
          totalBRL: toReais(typed + parcels),
          fixedBillsAndSubscriptionsBRL: toReais(typed),
          installmentsBRL: toReais(parcels),
          fixedBillsAndSubscriptions: items.map(({ name, kind, amountCents, dueDay }) => ({
            name,
            kind,
            estimatedAmountBRL: toReais(amountCents),
            ...(dueDay !== null && { dueDay }),
          })),
          installments: installments.map((item) => ({
            name: item.ownDescription ?? item.description,
            amountBRL: toReais(-item.amountCents),
            installment: `${item.installment?.number}/${item.installment?.total}`,
            date: item.date,
            category: user.category(item.categoryId),
            account: user.account(item.accountId),
          })),
        };
      }),
      notes: [
        "Committed amounts are estimates of what is already taken. Never add them to what was spent: " +
          "installments are also transactions, counted in the spending of their month.",
      ],
    };
  }
}

function describePeriod({ months, includesCurrentMonth, notes }: Period) {
  return {
    from: months[0] ?? null,
    to: months.at(-1) ?? null,
    months,
    monthCount: months.length,
    includesCurrentMonth,
    notes,
  };
}

// A double holds any amount in cents exactly, and its division by 100 prints with at most two decimals.
function toReais(cents: number) {
  return cents / 100;
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}
