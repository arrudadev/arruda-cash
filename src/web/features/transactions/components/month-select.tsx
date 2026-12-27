import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/global/components/ui/select";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { formatMonth, formatShortMonth, monthOptions } from "../lib/dates";

interface MonthSelectProps {
  month: string;
  onChange: (month: string) => void;
}

export function MonthSelect({ month, onChange }: MonthSelectProps) {
  const isMobile = useIsMobile();

  return (
    <Select value={month} onValueChange={(value) => value && onChange(value)}>
      <SelectTrigger aria-label="Mês">
        <SelectValue>{isMobile ? formatShortMonth(month) : formatMonth(month)}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end" className="max-h-80">
        {monthOptions(month).map((option) => (
          <SelectItem key={option} value={option}>
            {formatMonth(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
