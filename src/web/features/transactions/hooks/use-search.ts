import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useAccounts } from "@/features/accounts/hooks/use-accounts";
import { enabledAccountsByBank } from "@/features/accounts/lib/accounts";
import { currentMonth, isMonth } from "../lib/dates";
import type { TransactionSearch, View } from "../lib/transactions";

type Params = Partial<Record<"view" | "month" | "page" | "account", string>>;

/**
 * What the list shows. The month, the page, the tab and the account are in the address. The text is not, because it
 * may be personal, so it is lost when the page is left.
 */
export function useSearch() {
  const [params, setParams] = useSearchParams();
  const accounts = useAccounts();
  const [text, setText] = useState("");
  const [searchedText, setSearchedText] = useState("");

  useEffect(() => {
    const timeout = setTimeout(() => setSearchedText(text.trim()), 300);
    return () => clearTimeout(timeout);
  }, [text]);

  const month = params.get("month");
  const page = Number(params.get("page"));
  const accountId = params.get("account");
  // The address may have been typed, be of another user or have an account turned off since, which the filter
  // does not show.
  const canFilter =
    !accounts.data ||
    enabledAccountsByBank(accounts.data.banks).some((bank) =>
      bank.accounts.some(({ id }) => id === accountId),
    );
  const search: TransactionSearch = {
    view: params.get("view") === "review" ? "review" : "all",
    month: isMonth(month) ? month : currentMonth(),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    ...(accountId && canFilter && { accountId }),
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
    setView: (view: View) => change({ view: view === "review" ? view : "" }),
    setMonth: (value: string) => change({ month: value === currentMonth() ? "" : value }),
    setAccountId: (id: string | undefined) => change({ account: id ?? "" }),
    setPage: (value: number, options?: { replace: boolean }) =>
      change({ page: value > 1 ? String(value) : "" }, options),
    clearFilters: () => {
      clearText();
      change({ account: "" });
    },
  };
}

export type Search = ReturnType<typeof useSearch>;
