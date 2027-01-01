/** Gives a day as `2026-12-31`. */
export const localDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function currentMonth() {
  return localDay.format(new Date()).slice(0, 7);
}

export function addMonths(month: string, count: number) {
  const [year = 0, number = 0] = month.split("-").map(Number);
  // `Date` counts months from zero.
  return new Date(Date.UTC(year, number - 1 + count)).toISOString().slice(0, 7);
}

/** Never throws, and is `NaN` for what is not a month, because it also checks what was not validated yet. */
export function monthsBetween(first: string, last: string) {
  const position = (month: string) => {
    const [year = Number.NaN, number = Number.NaN] = month.split("-").map(Number);
    return year * 12 + number;
  };
  return position(last) - position(first);
}
