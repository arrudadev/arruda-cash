import type { AccountsService } from "@worker/modules/accounts/accounts.service";
import type { CategoriesService } from "@worker/modules/categories/categories.service";
import type { ImportStartService } from "@worker/modules/transactions/import-start.service";
import type {
  SpendingRequest,
  SpendingService,
  SpendingSide,
} from "@worker/modules/transactions/spending.service";
import { NotFoundError } from "@worker/platform/http/app-error";
import { type Period, type PeriodRequest, resolvePeriod } from "./mcp.period";

export interface SpendingFilters extends PeriodRequest {
  categoryId?: string | undefined;
  accountId?: string | undefined;
  type?: SpendingSide | "all" | undefined;
}

export const noCategory = { id: "none", name: "Sem categoria" };

export interface McpContextDependencies {
  spending: SpendingService;
  categories: CategoriesService;
  accounts: AccountsService;
  importStart: ImportStartService;
  /** In São Paulo, as `2026-12`. */
  currentMonth: () => string;
}

export type UserContext = Awaited<ReturnType<McpContext["of"]>>;

export class McpContext {
  constructor(private readonly dependencies: McpContextDependencies) {}

  async of(userId: string) {
    const [categories, accounts, available] = await Promise.all([
      this.dependencies.categories.list(userId),
      this.accounts(userId),
      this.available(userId),
    ]);
    const categoriesById = new Map(categories.map((category) => [category.id, category]));
    const accountsById = new Map(accounts.map((account) => [account.id, account]));
    const accountName = (id: string) => {
      const account = accountsById.get(id);
      return account ? `${account.bank} · ${account.name}` : "";
    };

    return {
      categories,
      accounts,
      available,
      categoryOf: (id: string | null) => (id === null ? undefined : categoriesById.get(id)),
      accountOf: (id: string | null) => accountsById.get(id ?? ""),
      category: (id: string | null) =>
        id === null || id === noCategory.id
          ? noCategory
          : { id, name: categoriesById.get(id)?.name ?? "" },
      account: (id: string | null) => ({ id: id ?? "", name: accountName(id ?? "") }),
    };
  }

  /** The months that a question is about, and what to ask the database for them. */
  periodOf(
    { category, account, categoryOf, accountOf, available }: UserContext,
    query: SpendingFilters,
    use: "totals" | "list",
  ): { period: Period; request: SpendingRequest; filters: AppliedFilters } {
    const { categoryId, accountId } = query;
    // The same answer for what is of someone else and what does not exist.
    if (categoryId && categoryId !== noCategory.id && !categoryOf(categoryId)) {
      throw new NotFoundError("Category not found. Use list_categories_and_accounts.");
    }
    if (accountId && !accountOf(accountId)) {
      throw new NotFoundError("Account not found. Use list_categories_and_accounts.");
    }

    const period = resolvePeriod(query, available, use);
    const type = query.type === "all" ? undefined : query.type;
    return {
      period,
      request: {
        from: period.months[0] ?? available.currentMonth,
        to: period.months.at(-1) ?? available.currentMonth,
        category: categoryId,
        accountId,
        type,
      },
      filters: {
        ...(categoryId && { category: category(categoryId) }),
        ...(accountId && { account: account(accountId) }),
        type: type ?? "all",
      },
    };
  }

  /** Nothing before the month the user imports from, nor before the first one with something. */
  async available(userId: string) {
    const [first, { month: importStart }] = await Promise.all([
      this.dependencies.spending.firstMonth(userId),
      this.dependencies.importStart.get(userId),
    ]);
    const firstMonth = first && importStart && importStart > first ? importStart : first;
    return { firstMonth, currentMonth: this.dependencies.currentMonth() };
  }

  async accounts(userId: string) {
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
}

export interface AppliedFilters {
  category?: { id: string; name: string };
  account?: { id: string; name: string };
  type: SpendingSide | "all";
}
