import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useAccounts } from "@/features/accounts/hooks/use-accounts";
import { enabledAccountsByBank } from "@/features/accounts/lib/accounts";
import { useCategories } from "@/features/categories/hooks/use-categories";
import { currentMonth, isMonth } from "../lib/dates";
import type { TransactionSearch, View } from "../lib/transactions";

type Params = Partial<Record<"view" | "month" | "page" | "account" | "category", string>>;

/**
 * What the list shows. The month, the page, the tab, the account and the category are in the address. The text is
 * not, because it may be personal, so it is lost when the page is left.
 */
export function useSearch() {
  const [params, setParams] = useSearchParams();
  const accounts = useAccounts();
  const categories = useCategories();
  const [text, setText] = useState("");
  const [searchedText, setSearchedText] = useState("");

  useEffect(() => {
    const timeout = setTimeout(() => setSearchedText(text.trim()), 300);
    return () => clearTimeout(timeout);
  }, [text]);

  const month = params.get("month");
  const page = Number(params.get("page"));
  const view = params.get("view");
  const accountId = params.get("account");
  const category = params.get("category");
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
    view: view === "review" || view === "ignored" ? view : "all",
    month: isMonth(month) ? month : currentMonth(),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    ...(accountId && canFilterAccount && { accountId }),
    ...(category && canFilterCategory && { category }),
    ...(searchedText && { text: searchedText }),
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

  function clearText() {
    setText("");
    setSearchedText("");
  }

  return {
    search,
    text,
    setText: (value: string) => {
      setText(value);
      if (search.page > 1) {
        change({}, { replace: true });
      }
    },
    clearText,
    setView: (value: View) => change({ view: value === "all" ? "" : value }),
    setMonth: (value: string) => change({ month: value === currentMonth() ? "" : value }),
    setAccountId: (id: string | undefined) => change({ account: id ?? "" }),
    setCategory: (value: string | undefined) => change({ category: value ?? "" }),
    setPage: (value: number, options?: { replace: boolean }) =>
      change({ page: value > 1 ? String(value) : "" }, options),
    clearFilters: () => {
      clearText();
      change({ account: "", category: "" });
    },
  };
}

export type Search = ReturnType<typeof useSearch>;
