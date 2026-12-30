import { plural } from "@/global/lib/plural";
import { type Found, formatSpent, type NarrowedBy } from "../lib/transactions";

interface FoundSummaryProps {
  by: NarrowedBy;
  total: number;
  found: Found;
}

export function FoundSummary({ by, total, found: { spentCents, uncounted } }: FoundSummaryProps) {
  const matched = `${by === "search" ? "A busca" : "O filtro"} achou ${plural(total, "lançamento", "lançamentos")}`;

  return (
    <p className="text-sm text-muted-foreground">
      {uncounted === total ? (
        `${matched}, que não ${total === 1 ? "conta" : "contam"} nos totais.`
      ) : (
        <>
          {matched}, somando{" "}
          <span className="font-medium text-foreground tabular-nums">
            {formatSpent(spentCents)}
          </span>
          .{uncounted === 1 && " 1 não aparece mais no banco e fica fora da soma."}
          {uncounted > 1 && ` ${uncounted} não aparecem mais no banco e ficam fora da soma.`}
        </>
      )}
    </p>
  );
}
