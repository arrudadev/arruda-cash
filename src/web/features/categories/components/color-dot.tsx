import { cn } from "cn";
import { type CategoryColor, colors } from "../lib/categories";

export function ColorDot({ color }: { color: CategoryColor }) {
  return (
    <span
      aria-hidden
      className={cn("size-2 shrink-0 self-center rounded-full", colors[color].dot)}
    />
  );
}
