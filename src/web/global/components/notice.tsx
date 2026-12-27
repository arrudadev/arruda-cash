import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface NoticeProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  /** What can be done about it. */
  children?: ReactNode;
}

export function Notice({ icon: Icon, title, description, children }: NoticeProps) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3 md:flex-row md:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Icon aria-hidden className="size-4 shrink-0" />
        <div className="flex min-w-0 flex-col gap-0.5 text-sm">
          <p className="font-medium">{title}</p>
          {description && <p className="text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}
