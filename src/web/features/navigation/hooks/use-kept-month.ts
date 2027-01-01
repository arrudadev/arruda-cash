import { useState } from "react";
import { useLocation } from "react-router";
import { currentMonth, isMonth } from "@/global/lib/dates";
import { hasMonth } from "../lib/destinations";

// Not stored, so that opening the app again starts in the current month.
export function useKeptMonth() {
  const { pathname, search } = useLocation();
  const [kept, setKept] = useState<string>();

  if (!hasMonth(pathname)) {
    return kept;
  }
  const asked = new URLSearchParams(search).get("month");
  const month = isMonth(asked) && asked !== currentMonth() ? asked : undefined;
  if (month !== kept) {
    setKept(month);
  }
  return month;
}
