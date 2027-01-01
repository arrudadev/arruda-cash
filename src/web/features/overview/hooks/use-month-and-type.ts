import { useSearchParams } from "react-router";
import { currentMonth, isMonth } from "@/global/lib/dates";
import { isOverviewType, type OverviewType, overviewParams } from "../lib/overview";

export function useMonthAndType() {
  const [params, setParams] = useSearchParams();
  const asked = params.get("month");
  const month = isMonth(asked) ? asked : currentMonth();
  const askedType = params.get("type");
  const type = isOverviewType(askedType) ? askedType : undefined;

  return {
    month,
    type,
    setMonth: (value: string) => setParams(overviewParams(value, type)),
    setType: (value: OverviewType | undefined) => setParams(overviewParams(month, value)),
  };
}
