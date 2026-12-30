import { useSearchParams } from "react-router";
import { currentMonth, isMonth } from "@/global/lib/dates";
import { type CommitmentTab, sectionKeys } from "../lib/commitments";

export function useMonthAndTab() {
  const [params, setParams] = useSearchParams();
  const month = params.get("month");
  const typed = params.get("tab");
  const tab: CommitmentTab = sectionKeys.find((key) => key === typed) ?? "all";

  function change(name: "month" | "tab", value: string) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      // Another month or tab is another list, which starts on its first page. The sort stays.
      next.delete("page");
      if (value) {
        next.set(name, value);
      } else {
        next.delete(name);
      }
      return next;
    });
  }

  return {
    month: isMonth(month) ? month : currentMonth(),
    tab,
    setMonth: (value: string) => change("month", value === currentMonth() ? "" : value),
    setTab: (value: CommitmentTab) => change("tab", value === "all" ? "" : value),
  };
}
