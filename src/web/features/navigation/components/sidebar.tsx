import { cn } from "cn";
import { NavLink } from "react-router";
import { AppIcon } from "@/global/components/app-icon";
import { accounts, categories, commitments, overview, transactions } from "../lib/destinations";
import { AccountMenu } from "./account-menu";
import { sidebarItem } from "./sidebar-item";

const items = [overview, transactions, commitments, categories, accounts];

export function Sidebar() {
  return (
    <div className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col gap-6 border-r p-4 md:flex">
      <div className="flex items-center gap-2.5 px-3 pt-4">
        <AppIcon className="size-6" />
        <span className="text-base font-semibold">Arruda Cash</span>
      </div>
      <nav aria-label="Menu lateral" className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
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
