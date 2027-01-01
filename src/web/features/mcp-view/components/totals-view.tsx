import { TotalFigure } from "@/features/overview/components/total-figure";
import { plural } from "@/global/lib/plural";
import { describeBlock, describeEmpty, describeTotalsComparison, formatReais } from "../lib/view";
import type { TotalsBlock } from "../lib/view-data";

export function TotalsView({ block }: { block: TotalsBlock }) {
  const { title, period, filters, totalBRL, monthlyAverageBRL, transactionCount } = block;

  return (
    <section aria-label={title}>
      <TotalFigure
        title={title}
        total={formatReais(totalBRL)}
        details={[
          describeBlock(period, filters),
          describeEmpty(period),
          period.monthCount > 1 && monthlyAverageBRL !== null
            ? `Média de ${formatReais(monthlyAverageBRL)} por mês`
            : undefined,
          transactionCount ? plural(transactionCount, "lançamento", "lançamentos") : undefined,
          describeTotalsComparison(block),
        ]}
      />
    </section>
  );
}
