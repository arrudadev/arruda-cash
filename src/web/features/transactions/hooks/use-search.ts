import { startTransition, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useAccounts } from "@/features/accounts/hooks/use-accounts";
import { enabledAccountsByBank } from "@/features/accounts/lib/accounts";
import { useCategories } from "@/features/categories/hooks/use-categories";
import { type PageSize, usePageSize } from "@/global/hooks/use-page-size";
import { currentMonth, isMonth } from "@/global/lib/dates";
import { nextSort, type Sort, type SortOption } from "@/global/lib/sort";
import {
  isReviewReason,
  isTransactionType,
  type ReviewReason,
  type SortKey,
  sortColumns,
  type TransactionSearch,
  type TransactionType,
  type View,
} from "../lib/transactions";

type Params = Partial<
  Record<
    "view" | "reason" | "month" | "page" | "account" | "category" | "type" | "sort" | "order",
    string
  >
>;

/** The text of the search is not in the address, because it may be personal, so it is lost when the page is left. */
export function useSearch() {
  const [params, setParams] = useSearchParams();
  const accounts = useAccounts();
  const categories = useCategories();
  const [text, setText] = useState("");
  const [searchedText, setSearchedText] = useState("");
  const [pageSize, setPageSize] = usePageSize();

  useEffect(() => {
    const timeout = setTimeout(() => setSearchedText(text.trim()), 300);
    return () => clearTimeout(timeout);
  }, [text]);

  const month = params.get("month");
  const page = Number(params.get("page"));
  const view = params.get("view");
  const reason = params.get("reason");
  const accountId = params.get("account");
  const category = params.get("category");
  const type = params.get("type");
  const sortKey = params.get("sort");
  const direction = params.get("order");
  const shownView = view === "review" || view === "ignored" ? view : "all";
  const column: SortOption | undefined =
    sortKey && Object.hasOwn(sortColumns, sortKey) ? sortColumns[sortKey as SortKey] : undefined;
  // Nothing ignored has a category, so there is nothing to sort by. And the default order is no sort.
  const sort: Sort<SortKey> | undefined =
    column &&
    (direction === "asc" || direction === "desc") &&
    direction !== column.defaultDirection &&
    !(shownView === "ignored" && sortKey === "category")
      ? { key: sortKey as SortKey, direction }
      : undefined;
  // The address may have been typed, be of another user or point at what was deleted or turned off since, which
  // the filters do not show.
  const canFilterCategory =
    !categories.data || category === "none" || categories.data.some(({ id }) => id === category);
  const canFilterAccount =
    !accounts.data ||
    enabledAccountsByBank(accounts.data.banks).some((bank) =>
      bank.accounts.some(({ id }) => id === accountId),
    );
  const search: TransactionSearch = {
    view: shownView,
    ...(shownView === "review" && isReviewReason(reason) && { reviewReason: reason }),
    month: isMonth(month) ? month : currentMonth(),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    pageSize,
    ...(accountId && canFilterAccount && { accountId }),
    ...(category && canFilterCategory && { category }),
    ...(isTransactionType(type) && { type }),
    ...(searchedText && { text: searchedText }),
    ...(sort && { sort }),
  };

  function change(changes: Params, options?: { replace: boolean }) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("page");
      for (const [name, value] of Object.entries(changes)) {
        if (value) {
          next.set(name, value);
        } else {
          next.delete(name);
        }
      }
      return next;
    }, options);
  }

  function firstPage() {
    if (search.page > 1) {
      change({}, { replace: true });
    }
  }

  function setSort(next: Sort<SortKey> | undefined) {
    change({ sort: next?.key ?? "", order: next?.direction ?? "" });
  }

  function clearText() {
    setText("");
    setSearchedText("");
  }

  return {
    search,
    text,
    setText: (value: string) => {
      setText(value);
      firstPage();
    },
    clearText,
    setView: (value: View) => change({ view: value === "all" ? "" : value }),
    setReviewReason: (value: ReviewReason | undefined) => change({ reason: value ?? "" }),
    showMissing: () => change({ view: "review", reason: "missing" }),
    setMonth: (value: string) => change({ month: value === currentMonth() ? "" : value }),
    setAccountId: (id: string | undefined) => change({ account: id ?? "" }),
    setCategory: (value: string | undefined) => change({ category: value ?? "" }),
    setType: (value: TransactionType | undefined) => change({ type: value ?? "" }),
    setSort,
    toggleSort: (key: SortKey) => setSort(nextSort(sort, key, sortColumns[key])),
    setPage: (value: number, options?: { replace: boolean }) =>
      change({ page: value > 1 ? String(value) : "" }, options),
    // The router delivers the new address in a transition. Out of it, the new size would be rendered first, with the
    // old page.
    setPageSize: (size: PageSize) =>
      startTransition(() => {
        setPageSize(size);
        firstPage();
      }),
    clearFilters: () => {
      change({ reason: "", account: "", category: "", type: "" });
    },
  };
}

export type Search = ReturnType<typeof useSearch>;
