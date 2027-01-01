import { cn } from "cn";
import { Card } from "@/global/components/ui/card";

export interface TotalFigureProps {
  title: string;
  total: string;
  details: (string | undefined)[];
  main?: boolean | undefined;
  className?: string;
}

export function TotalFigure({ title, total, details, main, className }: TotalFigureProps) {
  return (
    <Card className={cn("h-full gap-1 px-4 lg:px-6", className)}>
      <p className="text-muted-foreground">{title}</p>
      <p
        className={cn("font-semibold tracking-tight tabular-nums", main ? "text-4xl" : "text-3xl")}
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
  );
}
