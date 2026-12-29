import { useSearchParams } from "react-router";
import { currentMonth, isMonth } from "@/global/lib/dates";
import { type CommitmentTab, commitmentKinds } from "../lib/commitments";

/** The month and the tab of the page, which are in the address. */
export function useMonthAndTab() {
  const [params, setParams] = useSearchParams();
  const month = params.get("month");
  const typed = params.get("tab");
  const tab: CommitmentTab = commitmentKinds.find((kind) => kind === typed) ?? "all";

  function change(name: "month" | "tab", value: string) {
    setParams((current) => {
      const next = new URLSearchParams(current);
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
