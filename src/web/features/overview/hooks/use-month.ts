import { useSearchParams } from "react-router";
import { currentMonth, isMonth } from "@/global/lib/dates";

export function useMonth() {
  const [params, setParams] = useSearchParams();
  const month = params.get("month");

  return {
    month: isMonth(month) ? month : currentMonth(),
    setMonth: (value: string) => setParams(value === currentMonth() ? {} : { month: value }),
  };
}
