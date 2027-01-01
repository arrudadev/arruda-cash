import { cn } from "cn";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { buttonVariants } from "@/global/components/ui/button";

interface PageProps {
  title: string;
  /** Where the back arrow goes, on mobile only. */
  backTo?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function Page({ title, backTo, actions, children }: PageProps) {
  return (
    <main className="flex flex-1 flex-col gap-4 p-4 md:gap-6 md:p-8">
      <header className="flex min-h-11 flex-wrap items-center gap-x-1 gap-y-3 md:min-h-9">
        {backTo && (
          <Link
            to={backTo}
            aria-label="Voltar"
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon" }),
              "-ml-2 md:hidden [&_svg:not([class*='size-'])]:size-5",
            )}
          >
            <ArrowLeft aria-hidden />
          </Link>
        )}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {actions && (
          <div className="ml-auto flex flex-wrap items-center justify-end gap-3">{actions}</div>
        )}
      </header>
      {children}
    </main>
  );
}
