import { addMonths, monthsBetween } from "@worker/modules/transactions/months";
import { ValidationError } from "@worker/platform/http/app-error";

/** Months as `2026-12`. */
export interface PeriodRequest {
  from?: string | undefined;
  to?: string | undefined;
  /** That many closed months, up to the last one. */
  lastMonths?: number | undefined;
}

export interface Period {
  /** The months that are answered, the oldest first. Empty when there is nothing to answer about. */
  months: string[];
  includesCurrentMonth: boolean;
  /** What differs from what was asked, to be told along with the numbers. */
  notes: string[];
  /** The same for a screen, which says it in its own words. */
  startsAtFirstMonth?: true;
  empty?: EmptyPeriod;
}

export type EmptyPeriod = "no_transaction" | "no_closed_month" | "nothing_in_period";

export interface Available {
  /** `undefined` while nothing counts in any month. */
  firstMonth: string | undefined;
  currentMonth: string;
}

// An installment purchase rarely goes further, and it keeps the list of months short.
const monthsAhead = 24;

/**
 * Totals and averages are of closed months: the current one is only there when asked for, and nothing
 * after it. A list of transactions goes up to the current month by default, and further when asked.
 */
export function resolvePeriod(
  { from, to, lastMonths }: PeriodRequest,
  { firstMonth, currentMonth }: Available,
  use: "totals" | "list",
): Period {
  // An empty period would be told as a time in which nothing was spent.
  if (from && to && from > to) {
    throw new ValidationError([{ path: "to", message: "Must not be before 'from'" }]);
  }
  if (!firstMonth) {
    return empty("no_transaction", "There is no transaction yet.");
  }
  const notes: string[] = [];
  let startsAtFirstMonth = false;
  const lastClosed = addMonths(currentMonth, -1);

  let first = from ?? firstMonth;
  let last = to ?? defaultEnd(from, lastClosed, currentMonth, use);
  if (lastMonths) {
    last = lastClosed;
    first = addMonths(last, 1 - lastMonths);
  }

  const limit = use === "totals" ? currentMonth : addMonths(currentMonth, monthsAhead);
  if (last > limit) {
    last = limit;
    notes.push(
      use === "totals"
        ? `Months after ${currentMonth} are left out. Use get_commitments to see what is coming.`
        : `Nothing after ${limit} is listed.`,
    );
  }
  if (first < firstMonth) {
    // Only worth telling when a month was asked for.
    if (from || lastMonths) {
      notes.push(`There is nothing before ${firstMonth}, so the period starts there.`);
      startsAtFirstMonth = true;
    }
    first = firstMonth;
  }
  if (first > last) {
    return first === currentMonth
      ? empty(
          "no_closed_month",
          `There is no closed month yet. Ask with to=${currentMonth} to see the current one.`,
        )
      : empty("nothing_in_period", "There is no month with transactions in the period asked for.");
  }

  const months = Array.from({ length: monthsBetween(first, last) + 1 }, (_, index) =>
    addMonths(first, index),
  );
  const includesCurrentMonth = months.includes(currentMonth);
  if (includesCurrentMonth && use === "totals") {
    notes.push(`${currentMonth} is not over, and counts in the totals and averages.`);
  }
  return { months, includesCurrentMonth, notes, ...(startsAtFirstMonth && { startsAtFirstMonth }) };
}

// Asking from the current month on is asking for it.
function defaultEnd(
  from: string | undefined,
  lastClosed: string,
  currentMonth: string,
  use: "totals" | "list",
) {
  if (use === "list") {
    return from && from > currentMonth ? from : currentMonth;
  }
  return from && from > lastClosed ? currentMonth : lastClosed;
}

function empty(reason: EmptyPeriod, note: string): Period {
  return { months: [], includesCurrentMonth: false, notes: [note], empty: reason };
}
