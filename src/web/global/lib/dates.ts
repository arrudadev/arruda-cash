const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("pt-BR", options);
  return (date: Date) => formatter.format(date);
};
const dayAndMonth = format({ day: "numeric", month: "long" });
const weekday = format({ weekday: "long" });
const monthName = format({ month: "long" });
const monthAbbreviation = format({ month: "short" });

/** From "2026-01-15", in the time zone of the browser. `new Date` would read it as UTC, a day earlier in Brazil. */
function parseDay(day: string) {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

export function formatDate(day: string, now = new Date()) {
  const date = parseDay(day);
  const year = date.getFullYear() === now.getFullYear() ? "" : ` de ${date.getFullYear()}`;
  return `${dayAndMonth(date)}${year}`;
}

export function formatShortDate(day: string, now = new Date()) {
  const [year, month, date] = day.split("-");
  return year === String(now.getFullYear()) ? `${date}/${month}` : `${date}/${month}/${year}`;
}

export function formatDay(day: string, now = new Date()) {
  return `${formatDate(day, now)}, ${weekday(parseDay(day)).replace("-feira", "")}`;
}

export function formatMonthName(day: string) {
  return monthName(parseDay(day));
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

export function formatMonth(month: string) {
  const date = parseDay(month);
  return `${monthName(date)} de ${date.getFullYear()}`;
}

export function shortMonthName(month: string) {
  return monthAbbreviation(parseDay(month)).replace(".", "");
}

export function addMonths(month: string, count: number) {
  const date = parseDay(month);
  date.setMonth(date.getMonth() + count);
  const moved = toMonth(date);
  return isMonth(moved) ? moved : month;
}

export function monthsOfYear(month: string) {
  const year = parseDay(month).getFullYear();
  return Array.from({ length: 12 }, (_, index) => toMonth(new Date(year, index)));
}
