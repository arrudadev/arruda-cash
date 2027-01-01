import { cn } from "cn";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { MonthPicker } from "@/global/components/month-picker";
import { Button } from "@/global/components/ui/button";
import { addMonths, formatMonth } from "@/global/lib/dates";

interface MonthNavigatorProps {
  month: string;
  onChange: (month: string) => void;
  /** Only for the arrow: the picker still reaches what was moved before it on purpose. */
  firstMonth?: string | null | undefined;
  className?: string;
}

export function MonthNavigator({ month, onChange, firstMonth, className }: MonthNavigatorProps) {
  const previous = addMonths(month, -1);
  const next = addMonths(month, 1);

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <ArrowButton
        label="Mês anterior"
        disabled={previous === month || (!!firstMonth && month <= firstMonth)}
        onClick={() => onChange(previous)}
      >
        <ChevronLeft aria-hidden />
      </ArrowButton>
      {/* Of one width, so that the arrows stay put under the pointer from one month to the next. */}
      <MonthPicker month={month} onChange={onChange} className="max-md:flex-1 md:w-44" />
      <ArrowButton label="Próximo mês" disabled={next === month} onClick={() => onChange(next)}>
        <ChevronRight aria-hidden />
      </ArrowButton>
      <span aria-live="polite" className="sr-only">
        {formatMonth(month)}
      </span>
    </div>
  );
}

interface ArrowButtonProps {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}

function ArrowButton({ label, disabled, onClick, children }: ArrowButtonProps) {
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={label}
      disabled={disabled}
      // Without it, reaching the first month would take the focus away from the arrow.
      focusableWhenDisabled
      className="data-disabled:pointer-events-none data-disabled:opacity-50"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
