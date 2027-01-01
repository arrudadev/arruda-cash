import { useState } from "react";
import {
  CommitmentLegend,
  commitmentBars,
  spentBars,
} from "@/features/overview/components/history-bars";
import {
  type BarControl,
  type MonthBar,
  MonthBars,
} from "@/features/overview/components/month-bars";
import { SectionCard } from "@/features/overview/components/section-card";
import { formatMonth } from "@/global/lib/dates";
import { useWidth } from "../hooks/use-width";
import { describeBlock, describeEmpty, formatReais, toCents } from "../lib/view";
import type { CommitmentsByMonthBlock, SpendingByMonthBlock } from "../lib/view-data";
import { EmptyBlock } from "./empty-block";

// Narrower than this, the values of two bars side by side would run into each other.
const widthOfValue = 48;

export function SpendingByMonthView({ block }: { block: SpendingByMonthBlock }) {
  const { title, period, filters, months, onlyTheLastMonths } = block;
  const [chosen, setChosen] = useState(months.at(-1)?.month ?? "");
  const description = describeBlock(
    period,
    filters,
    onlyTheLastMonths ? ["os 12 últimos meses do período"] : [],
  );

  if (!months.length) {
    return (
      <EmptyBlock
        title={title}
        description={description}
        message={describeEmpty(period) ?? "Nada a mostrar."}
      />
    );
  }
  const open = months.find(({ month }) => month === chosen);

  return (
    <Chart
      title={title}
      description={description}
      month={chosen}
      line={open && `Em ${formatMonth(open.month)}: ${formatReais(open.totalBRL)}.`}
      bars={spentBars(
        months.map(({ month, totalBRL, transactionCount }) => ({
          month,
          spentCents: toCents(totalBRL),
          count: transactionCount,
        })),
        chosen,
      )}
      onChoose={setChosen}
    />
  );
}

export function CommitmentsByMonthView({
  block,
  currentMonth,
}: {
  block: CommitmentsByMonthBlock;
  currentMonth: string;
}) {
  const { title, period, months } = block;
  const [chosen, setChosen] = useState(
    months.find(({ month }) => month === currentMonth)?.month ?? months[0]?.month ?? "",
  );

  if (!months.some(({ totalBRL }) => totalBRL)) {
    return (
      <EmptyBlock
        title={title}
        description={describeBlock(period)}
        message="Nada comprometido nesse período."
      />
    );
  }
  const open = months.find(({ month }) => month === chosen);

  return (
    <Chart
      title={title}
      description={describeBlock(period, undefined, ["estimativa"])}
      month={chosen}
      line={
        open &&
        `Em ${formatMonth(open.month)}: ${formatReais(open.totalBRL)}, sendo ${formatReais(open.installmentsBRL)} em parcelas e ${formatReais(open.fixedBillsAndSubscriptionsBRL)} em contas fixas e assinaturas.`
      }
      bars={commitmentBars(
        months.map((total) => ({
          month: total.month,
          billsCents: toCents(total.fixedBillsAndSubscriptionsBRL),
          installmentsCents: toCents(total.installmentsBRL),
        })),
        chosen,
      )}
      onChoose={setChosen}
    >
      <CommitmentLegend />
    </Chart>
  );
}

interface ChartProps {
  title: string;
  description: string;
  month: string;
  /** What the chosen bar is worth, which a narrow chart has no room to write over every bar. */
  line: string | undefined;
  bars: MonthBar[];
  onChoose: (month: string) => void;
  children?: React.ReactNode;
}

function Chart({ title, description, month, line, bars, onChoose, children }: ChartProps) {
  const [ref, width] = useWidth();
  const choose = (value: string, props: BarControl) => (
    <button type="button" onClick={() => onChoose(value)} {...props} />
  );

  return (
    <SectionCard title={title} description={description}>
      <div ref={ref} className="flex flex-col gap-3 px-4 pb-4">
        <p aria-live="polite">{line}</p>
        <MonthBars
          month={month}
          bars={bars}
          control={choose}
          compact={width > 0 && width / bars.length < widthOfValue}
        />
        {children}
      </div>
    </SectionCard>
  );
}
