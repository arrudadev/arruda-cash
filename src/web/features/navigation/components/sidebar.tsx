import { cn } from "cn";
import { NavLink } from "react-router";
import {
  accounts,
  categories,
  commitments,
  overview,
  pathInMonth,
  transactions,
} from "../lib/destinations";
import { AccountMenu } from "./account-menu";
import { AppBrand } from "./app-brand";
import { sidebarItem } from "./sidebar-item";

const items = [overview, transactions, commitments, categories, accounts];

export function Sidebar({ month }: { month: string | undefined }) {
  return (
    <div className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col gap-6 border-r p-4 md:flex">
      <AppBrand className="px-3 pt-4" />
      <nav aria-label="Menu lateral" className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={pathInMonth(to, month)}
            end={to === "/"}
            className={({ isActive }) => cn(sidebarItem, isActive && "bg-accent text-foreground")}
          >
            <Icon aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>
      <AccountMenu />
    </div>
  );
}
