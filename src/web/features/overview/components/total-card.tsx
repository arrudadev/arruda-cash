import { Link } from "react-router";
import { TotalFigure, type TotalFigureProps } from "./total-figure";

export function TotalCard({ to, ...figure }: TotalFigureProps & { to: string }) {
  return (
    <Link
      to={to}
      className="group rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <TotalFigure {...figure} className="transition-shadow group-hover:ring-foreground/25" />
    </Link>
  );
}
