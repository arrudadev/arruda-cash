import { cn } from "cn";
import { Menu } from "lucide-react";
import { Link, NavLink, useMatch } from "react-router";
import { commitments, overview, pathInMonth, transactions } from "../lib/destinations";

const items = [{ ...overview, label: "Início" }, transactions, commitments];

const item =
  "flex h-12 flex-col items-center justify-center gap-1 rounded-lg px-0.5 font-medium text-muted-foreground text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-5";

export function BottomBar({ month }: { month: string | undefined }) {
  const onMore = useMatch("/more") !== null;
  const onCategories = useMatch("/categories") !== null;
  const onAccounts = useMatch("/accounts") !== null;
  const underMore = onCategories || onAccounts;

  // Each column starts at the width of its label and gets an equal share of what is left, so the space between labels is
  // even. When enlarged text does not fit, the longest labels are cut first and the bar stays as wide as the screen.
  return (
    <nav
      aria-label="Menu inferior"
      className="sticky bottom-0 grid auto-cols-[minmax(0,auto)] grid-flow-col border-t bg-background p-2 md:hidden"
    >
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={pathInMonth(to, month)}
          end={to === "/"}
          className={({ isActive }) => cn(item, isActive && "text-foreground")}
        >
          <Icon aria-hidden />
          <span className="max-w-full truncate">{label}</span>
        </NavLink>
      ))}
      <Link
        to="/more"
        aria-current={onMore ? "page" : underMore || undefined}
        className={cn(item, (onMore || underMore) && "text-foreground")}
      >
        <Menu aria-hidden />
        <span className="max-w-full truncate">Mais</span>
      </Link>
    </nav>
  );
}
