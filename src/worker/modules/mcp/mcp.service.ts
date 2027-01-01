import type { AccountsService } from "@worker/modules/accounts/accounts.service";
import type { CategoriesService } from "@worker/modules/categories/categories.service";
import type { CommitmentsService } from "@worker/modules/commitments/commitments.service";
import type { ImportStartService } from "@worker/modules/transactions/import-start.service";
import { addMonths, monthsBetween } from "@worker/modules/transactions/months";
import type { SpendingService, SpendingSide } from "@worker/modules/transactions/spending.service";
import { NotFoundError, ValidationError } from "@worker/platform/http/app-error";
import { type Period, type PeriodRequest, resolvePeriod } from "./mcp.period";

export interface SpendingFilters extends PeriodRequest {
  categoryId?: string | undefined;
  accountId?: string | undefined;
  type?: SpendingSide | "all" | undefined;
}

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

const noCategory = { id: "none", name: "Sem categoria" };
const typeNames = { fixed: "Fixos", variable: "Variáveis" } as const;

interface McpDependencies {
  spending: SpendingService;
  categories: CategoriesService;
  accounts: AccountsService;
  importStart: ImportStartService;
  commitments: CommitmentsService;
  /** In São Paulo, as `2026-12`. */
  currentMonth: () => string;
}

/** What the tools answer, with names in place of IDs and amounts in reais. */
export class McpService {
  constructor(private readonly dependencies: McpDependencies) {}

  async categoriesAndAccounts(userId: string) {
    const [categories, accounts, available] = await Promise.all([
      this.categoriesOf(userId),
      this.accountsOf(userId),
      this.availableTo(userId),
    ]);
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
    const context = await this.contextOf(userId, query, "totals");
    const { period, names } = context;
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
        const nameOf = groupBy === "category" ? names.category : names.account;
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
    const context = await this.contextOf(userId, query, "list");
    const { period, names } = context;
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
        category: names.category(item.categoryId),
        account: names.account(item.accountId),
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
    const [byMonth, names] = await Promise.all([
      this.dependencies.commitments.listByMonths(userId, months as [string, ...string[]]),
      this.namesOf(userId),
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
            category: names.category(item.categoryId),
            account: names.account(item.accountId),
          })),
        };
      }),
      notes: [
        "Committed amounts are estimates of what is already taken. Never add them to what was spent: " +
          "installments are also transactions, counted in the spending of their month.",
      ],
    };
  }

  private async contextOf(userId: string, query: SpendingFilters, use: "totals" | "list") {
    const [names, available] = await Promise.all([this.namesOf(userId), this.availableTo(userId)]);
    const { categoryId, accountId } = query;
    // The same answer for what is of someone else and what does not exist.
    if (categoryId && categoryId !== noCategory.id && !names.hasCategory(categoryId)) {
      throw new NotFoundError("Category not found. Use list_categories_and_accounts.");
    }
    if (accountId && !names.hasAccount(accountId)) {
      throw new NotFoundError("Account not found. Use list_categories_and_accounts.");
    }

    const period = resolvePeriod(query, available, use);
    const type = query.type === "all" ? undefined : query.type;
    return {
      names,
      period,
      request: {
        from: period.months[0] ?? available.currentMonth,
        to: period.months.at(-1) ?? available.currentMonth,
        category: categoryId,
        accountId,
        type,
      },
      filters: {
        ...(categoryId && { category: names.category(categoryId) }),
        ...(accountId && { account: names.account(accountId) }),
        type: type ?? "all",
      },
    };
  }

  // Nothing before the month the user imports from, nor before the first one with something.
  private async availableTo(userId: string) {
    const [first, { month: importStart }] = await Promise.all([
      this.dependencies.spending.firstMonth(userId),
      this.dependencies.importStart.get(userId),
    ]);
    const firstMonth = first && importStart && importStart > first ? importStart : first;
    return { firstMonth, currentMonth: this.dependencies.currentMonth() };
  }

  private categoriesOf(userId: string) {
    return this.dependencies.categories.list(userId);
  }

  private async accountsOf(userId: string) {
    const { banks } = await this.dependencies.accounts.list(userId);
    return banks.flatMap((bank) =>
      bank.accounts.map(({ id, displayName, originalName, type, lastDigits }) => ({
        id,
        name: displayName ?? originalName,
        bank: bank.name,
        type,
        lastDigits,
      })),
    );
  }

  private async namesOf(userId: string) {
    const [categories, accounts] = await Promise.all([
      this.categoriesOf(userId),
      this.accountsOf(userId),
    ]);
    const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));
    const accountNames = new Map(accounts.map(({ id, name, bank }) => [id, `${bank} · ${name}`]));

    return {
      hasCategory: (id: string) => categoryNames.has(id),
      hasAccount: (id: string) => accountNames.has(id),
      category: (id: string | null) =>
        id === null || id === noCategory.id
          ? noCategory
          : { id, name: categoryNames.get(id) ?? "" },
      account: (id: string | null) => ({ id: id ?? "", name: accountNames.get(id ?? "") ?? "" }),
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
