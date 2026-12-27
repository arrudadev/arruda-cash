import { cn } from "cn";
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type RefObject, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/global/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/global/components/ui/popover";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import {
  addMonths,
  currentMonth,
  formatMonth,
  formatShortMonth,
  monthsOfYear,
  shortMonthName,
} from "../lib/dates";

const steps: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -3,
  ArrowDown: 3,
  PageUp: -12,
  PageDown: 12,
};

interface MonthPickerProps {
  month: string;
  onChange: (month: string) => void;
}

export function MonthPicker({ month, onChange }: MonthPickerProps) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const focused = useRef<HTMLButtonElement>(null);
  const label = isMobile ? formatShortMonth(month) : formatMonth(month);

  function choose(value: string) {
    setOpen(false);
    if (value !== month) {
      onChange(value);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            aria-label={`Mês: ${label}`}
            className="font-normal max-md:px-3"
          />
        }
      >
        <CalendarIcon aria-hidden className="text-muted-foreground" />
        {label}
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Escolher mês" initialFocus={focused}>
        <Months key={month} selected={month} onChoose={choose} focused={focused} />
      </PopoverContent>
    </Popover>
  );
}

interface MonthsProps {
  selected: string;
  onChoose: (month: string) => void;
  focused: RefObject<HTMLButtonElement | null>;
}

function Months({ selected, onChoose, focused }: MonthsProps) {
  const [cursor, setCursor] = useState(selected);
  const current = currentMonth();
  const months = monthsOfYear(cursor);

  function moveWithKeys(event: KeyboardEvent) {
    const step = steps[event.key];
    if (step) {
      event.preventDefault();
      flushSync(() => setCursor(addMonths(cursor, step)));
      focused.current?.focus();
    }
  }

  return (
    <>
      <div className="flex items-center justify-between">
        <YearButton label="Ano anterior" cursor={cursor} step={-12} onMove={setCursor}>
          <ChevronLeft aria-hidden />
        </YearButton>
        <p aria-live="polite" className="font-medium">
          {cursor.slice(0, 4)}
        </p>
        <YearButton label="Próximo ano" cursor={cursor} step={12} onMove={setCursor}>
          <ChevronRight aria-hidden />
        </YearButton>
      </div>
      <fieldset aria-label="Meses" className="grid grid-cols-3 gap-1">
        {months.map((month) => (
          <Button
            key={month}
            ref={month === cursor ? focused : undefined}
            tabIndex={month === cursor ? 0 : -1}
            variant={month === selected ? "default" : "ghost"}
            aria-label={formatMonth(month)}
            aria-pressed={month === selected}
            aria-current={month === current ? "date" : undefined}
            className={cn(month === current && month !== selected && "border-ring")}
            onKeyDown={moveWithKeys}
            onClick={() => onChoose(month)}
          >
            {shortMonthName(month)}
          </Button>
        ))}
      </fieldset>
      <Button variant="outline" onClick={() => onChoose(current)}>
        Mês atual
      </Button>
    </>
  );
}

interface YearButtonProps {
  label: string;
  cursor: string;
  step: number;
  onMove: (month: string) => void;
  children: ReactNode;
}

function YearButton({ label, cursor, step, onMove, children }: YearButtonProps) {
  const next = addMonths(cursor, step);

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      disabled={next === cursor}
      // Without it, reaching the last year would take the focus out of the popover.
      focusableWhenDisabled
      className="data-disabled:pointer-events-none data-disabled:opacity-50"
      onClick={() => onMove(next)}
    >
      {children}
    </Button>
  );
}
