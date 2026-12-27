const monthsOfFirstRead = 12;
// Pluggy may change or add a transaction days after it happened.
const daysReadAgain = 90;

/** The first day to read, as `2026-12-31`. `lastReadAt` is when the last complete read started. */
export function firstDayToRead(startedAt: Date, lastReadAt: Date | null) {
  const day = new Date(lastReadAt ?? startedAt);
  if (lastReadAt) {
    day.setUTCDate(day.getUTCDate() - daysReadAgain);
  } else {
    day.setUTCMonth(day.getUTCMonth() - monthsOfFirstRead);
    // February 29 becomes March 1, and the last day of February would never be read.
    if (day.getUTCDate() !== startedAt.getUTCDate()) {
      day.setUTCDate(0);
    }
  }
  return day.toISOString().slice(0, 10);
}
