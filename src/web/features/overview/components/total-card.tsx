import { cn } from "cn";
import { Link } from "react-router";
import { Card } from "@/global/components/ui/card";

interface TotalCardProps {
  to: string;
  title: string;
  total: string;
  details: (string | undefined)[];
  main?: boolean;
}

export function TotalCard({ to, title, total, details, main }: TotalCardProps) {
  return (
    <Link
      to={to}
      className="group rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Card className="h-full gap-1 px-4 transition-shadow group-hover:ring-foreground/25 lg:px-6">
        <p className="text-muted-foreground">{title}</p>
        <p
          className={cn(
            "font-semibold tracking-tight tabular-nums",
            main ? "text-4xl" : "text-3xl",
          )}
        >
          {total}
        </p>
        {details.map(
          (detail) =>
            detail && (
              <p key={detail} className="text-muted-foreground">
                {detail}
              </p>
            ),
        )}
      </Card>
    </Link>
  );
}
