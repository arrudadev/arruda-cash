import { cn } from "cn";
import type { ReactNode } from "react";
import { Card } from "@/global/components/ui/card";

interface SectionCardProps {
  title: string;
  description?: string | undefined;
  action?: ReactNode;
  busy?: boolean;
  children: ReactNode;
}

export function SectionCard({ title, description, action, busy, children }: SectionCardProps) {
  return (
    <section aria-label={title} aria-busy={busy}>
      <Card className="@container gap-0 py-0">
        <div
          className={cn(
            "flex flex-wrap justify-between gap-x-3 gap-y-2 px-4 py-3",
            description ? "items-start" : "items-center",
          )}
        >
          <div className="min-w-0">
            <h2 className="font-heading text-base font-medium">{title}</h2>
            {description && <p className="text-muted-foreground">{description}</p>}
          </div>
          {/* A button is taller than the title, which would make the header taller than the others. */}
          {action && <div className={cn("ml-auto", !description && "-my-1.5")}>{action}</div>}
        </div>
        {children}
      </Card>
    </section>
  );
}
