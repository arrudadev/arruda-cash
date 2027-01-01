import { type CategoryColor, colors } from "@/features/categories/lib/categories";
import { capitalize } from "@/features/overview/lib/overview";
import { formatSpent } from "@/features/transactions/lib/transactions";
import { formatMonth, formatMonthName, shortMonthName } from "@/global/lib/dates";
import type { TotalsBlock, ViewData, ViewFilters, ViewPeriod } from "./view-data";

export function toCents(reais: number) {
  return Math.round(reais * 100);
}

export function formatReais(reais: number) {
  return formatSpent(toCents(reais));
}

export function isViewData(value: unknown): value is ViewData {
  return !!value && typeof value === "object" && "blocks" in value && Array.isArray(value.blocks);
}

export function categoryColor(color: string | null | undefined): CategoryColor | undefined {
  return color && Object.hasOwn(colors, color) ? (color as CategoryColor) : undefined;
}

const emptyPeriods = {
  no_transaction: "Ainda não há lançamentos.",
  no_closed_month: "Ainda não há um mês fechado.",
  nothing_in_period: "Não há lançamentos nesse período.",
};

export function describeEmpty({ empty }: ViewPeriod) {
  return empty && emptyPeriods[empty];
}

export function nameOfPeriod({ from, to }: ViewPeriod) {
  if (!from || !to) {
    return "período sem lançamentos";
  }
  if (from === to) {
    return formatMonth(from);
  }
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${sameYear ? formatMonthName(from) : formatMonth(from)} a ${formatMonth(to)}`;
}

/** For the head of a column, where the whole name does not fit. */
export function shortNameOfPeriod({ from, to }: ViewPeriod) {
  if (!from || !to) {
    return "—";
  }
  const short = (month: string) => `${shortMonthName(month)}/${month.slice(2, 4)}`;
  return from === to ? short(from) : `${short(from)} a ${short(to)}`;
}

const typeNames = { all: undefined, fixed: "Fixos", variable: "Variáveis" };

export function describeBlock(period: ViewPeriod, filters?: ViewFilters, more: string[] = []) {
  return [
    period.from && capitalize(nameOfPeriod(period)),
    period.monthCount > 1 && `${period.monthCount} meses`,
    period.includesCurrentMonth && "inclui o mês em andamento",
    period.startsAtFirstMonth && "desde o primeiro mês com dados",
    filters && typeNames[filters.type],
    filters?.category?.name,
    filters?.account?.name,
    filters?.search && `busca: ${filters.search}`,
    ...more,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Periods of different lengths are compared by their monthly averages, or the longer would always win. */
export function describeTotalsComparison({
  period,
  totalBRL,
  monthlyAverageBRL,
  previous,
}: TotalsBlock) {
  if (!previous) {
    return undefined;
  }
  if (!previous.period.monthCount || !period.monthCount) {
    return "Sem dados nos dois períodos para comparar.";
  }
  const byAverage = previous.period.monthCount !== period.monthCount;
  const cents = toCents(byAverage ? (monthlyAverageBRL ?? 0) : totalBRL);
  const before = toCents(byAverage ? (previous.monthlyAverageBRL ?? 0) : previous.totalBRL);
  const name = nameOfPeriod(previous.period);
  const difference = cents - before;
  const amount = formatSpent(Math.abs(difference));
  const direction = difference > 0 ? "mais" : "menos";
  const value = formatSpent(before);

  if (byAverage) {
    const compared = difference ? `${amount} a ${direction} que a` : "igual à";
    return `Por mês, ${compared} média de ${name} (${value}).`;
  }
  return difference
    ? `${amount} a ${direction} que em ${name} (${value}).`
    : `Igual a ${name} (${value}).`;
}
