import { cn } from "cn";

export function AppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" className={cn("shrink-0", className)}>
      <rect width="512" height="512" rx="112.64" className="fill-muted" />
      <rect x="80" y="256" width="96" height="160" rx="10" className="fill-muted-foreground" />
      <rect x="208" y="96" width="96" height="320" rx="10" className="fill-muted-foreground" />
      <rect x="336" y="192" width="96" height="224" rx="10" className="fill-foreground" />
    </svg>
  );
}
