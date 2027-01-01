import { ArrowLeftRight, CalendarCheck, Landmark, LayoutDashboard, Tags } from "lucide-react";
import { matchPath } from "react-router";

export const overview = { to: "/", label: "Visão geral", icon: LayoutDashboard };
export const transactions = { to: "/transactions", label: "Lançamentos", icon: ArrowLeftRight };
export const commitments = { to: "/commitments", label: "Compromissos", icon: CalendarCheck };
export const categories = { to: "/categories", label: "Categorias e regras", icon: Tags };
export const accounts = { to: "/accounts", label: "Bancos e cartões", icon: Landmark };

const withMonth = [overview, transactions, commitments];

export function hasMonth(pathname: string) {
  return withMonth.some(({ to }) => matchPath(to, pathname));
}

export function pathInMonth(to: string, month: string | undefined) {
  return month && hasMonth(to) ? `${to}?month=${month}` : to;
}
