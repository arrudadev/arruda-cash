import { cn } from "cn";
import { Link } from "react-router";
import { Card } from "@/global/components/ui/card";

interface TotalCardProps {
  to: string;
  title: string;
  total: string;
  detail?: string | undefined;
  main?: boolean;
  className?: string;
}

export function TotalCard({ to, title, total, detail, main, className }: TotalCardProps) {
  return (
    <Link
      to={to}
      className={cn(
        "group rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      <Card className="h-full gap-1 px-4 transition-shadow group-hover:ring-foreground/25 md:px-3 lg:px-6">
        <p className="text-muted-foreground">{title}</p>
        {/* By the width of the three together, which the screen does not tell, because of the sidebar. */}
        <p
          className={cn(
            "font-semibold tracking-tight tabular-nums @5xl:text-4xl",
            main ? "text-4xl @3xl:text-3xl" : "text-3xl",
          )}
        >
          {total}
        </p>
        {detail && <p className="text-muted-foreground">{detail}</p>}
      </Card>
    </Link>
  );
}
