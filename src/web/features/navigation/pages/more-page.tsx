import { ChevronRight, LogOut, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { SignOutDialog } from "@/features/auth/components/sign-out-dialog";
import { useSession } from "@/features/auth/hooks/use-session";
import { Page } from "@/global/components/page";
import { accounts, categories } from "../lib/destinations";

const row =
  "flex h-16 w-full items-center gap-3 px-4 text-left font-medium text-sm outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset";

export function MorePage() {
  const { data: session } = useSession();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <Page title="Mais">
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {[categories, accounts].map(({ to, label, icon }) => (
          <li key={to}>
            <Link to={to} className={row}>
              <RowIcon icon={icon} />
              <span className="flex-1">{label}</span>
              <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
        <li>
          <button type="button" className={row} onClick={() => setSigningOut(true)}>
            <RowIcon icon={LogOut} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span>Sair</span>
              <span className="truncate font-normal text-muted-foreground">
                {session?.user.email}
              </span>
            </span>
          </button>
        </li>
      </ul>
      <SignOutDialog open={signingOut} onOpenChange={setSigningOut} />
    </Page>
  );
}

function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
      <Icon aria-hidden className="size-4" />
    </span>
  );
}
