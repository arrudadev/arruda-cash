import { Link } from "react-router";
import { Card } from "@/global/components/ui/card";

interface TotalCardProps {
  to: string;
  title: string;
  total: string;
  detail?: string | undefined;
}

export function TotalCard({ to, title, total, detail }: TotalCardProps) {
  return (
    <Link
      to={to}
      className="group rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Card className="h-full gap-1 px-4 transition-shadow group-hover:ring-foreground/25 md:px-3 lg:px-6">
        <p className="text-muted-foreground">{title}</p>
        {/* Smaller between `md` and `lg`, where the two cards are at their narrowest. */}
        <p className="text-4xl font-semibold tracking-tight tabular-nums md:text-3xl lg:text-4xl">
          {total}
        </p>
        {detail && <p className="text-muted-foreground">{detail}</p>}
      </Card>
    </Link>
  );
}
