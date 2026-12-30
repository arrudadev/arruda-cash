import { cn } from "cn";
import { Menu } from "lucide-react";
import { Link, NavLink, useMatch } from "react-router";
import { commitments, overview, transactions } from "../lib/destinations";

const items = [{ ...overview, label: "Início" }, transactions, commitments];

// `flex-auto` gives each item its label plus an equal share of what is left, so the space between labels is even.
// Equal widths would leave it uneven, and the longest labels would overlap on a narrow phone.
const item =
  "flex h-12 flex-auto flex-col items-center justify-center gap-1 rounded-lg font-medium text-muted-foreground text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-5";

export function BottomBar() {
  const onMore = useMatch("/more") !== null;
  const onCategories = useMatch("/categories") !== null;
  const onAccounts = useMatch("/accounts") !== null;
  const underMore = onCategories || onAccounts;

  return (
    <nav
      aria-label="Menu inferior"
      className="sticky bottom-0 flex border-t bg-background p-2 md:hidden"
    >
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/"}
          className={({ isActive }) => cn(item, isActive && "text-foreground")}
        >
          <Icon aria-hidden />
          {label}
        </NavLink>
      ))}
      <Link
        to="/more"
        aria-current={onMore ? "page" : underMore || undefined}
        className={cn(item, (onMore || underMore) && "text-foreground")}
      >
        <Menu aria-hidden />
        Mais
      </Link>
    </nav>
  );
}
