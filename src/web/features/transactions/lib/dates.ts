const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("pt-BR", options);
  return (date: Date) => formatter.format(date);
};
const dayAndMonth = format({ day: "numeric", month: "long" });
const weekday = format({ weekday: "long" });
const monthName = format({ month: "long" });
const shortMonthName = format({ month: "short" });

/** From "2026-01-15", in the time zone of the browser. `new Date` would read it as UTC, a day earlier in Brazil. */
function parseDay(day: string) {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

/** "15 de janeiro, sexta", with the year when it is not the current one. */
export function formatDay(day: string, now = new Date()) {
  const date = parseDay(day);
  const year = date.getFullYear() === now.getFullYear() ? "" : ` de ${date.getFullYear()}`;
  return `${dayAndMonth(date)}${year}, ${weekday(date).replace("-feira", "")}`;
}

function toMonth(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function currentMonth(now = new Date()) {
  return toMonth(now);
}

export function isMonth(value: string | null): value is string {
  return value !== null && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
}

/** "janeiro de 2026" */
export function formatMonth(month: string) {
  const date = parseDay(month);
  return `${monthName(date)} de ${date.getFullYear()}`;
}

/** "jan 2026" */
export function formatShortMonth(month: string) {
  const date = parseDay(month);
  return `${shortMonthName(date).replace(".", "")} ${date.getFullYear()}`;
}

/**
 * The newest first, from a year after to a year before the current and the selected months. Installments are
 * already there in the months to come, and choosing the last one brings more, so every month can be reached.
 */
export function monthOptions(selected: string, now = new Date()) {
  const current = currentMonth(now);
  const date = parseDay(selected > current ? selected : current);
  const last = parseDay(selected < current ? selected : current);
  date.setMonth(date.getMonth() + 12);
  last.setMonth(last.getMonth() - 12);

  const options: string[] = [];
  for (; date >= last; date.setMonth(date.getMonth() - 1)) {
    options.push(toMonth(date));
  }
  return options;
}
