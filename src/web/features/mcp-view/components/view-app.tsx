import type { Transport } from "@modelcontextprotocol/client";
import { cn } from "cn";
import { Maximize2, Minimize2 } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/global/components/ui/button";
import { Skeleton } from "@/global/components/ui/skeleton";
import { useView } from "../hooks/use-view";
import type { ViewBlock, ViewData } from "../lib/view-data";
import { BreakdownView } from "./breakdown-view";
import { CommitmentsByMonthView, SpendingByMonthView } from "./months-view";
import { TotalsView } from "./totals-view";
import { TransactionsView } from "./transactions-view";

export function ViewApp({ transport }: { transport?: Transport }) {
  const { result, host, toggleFullscreen } = useView(transport);
  const fullscreen = host.displayMode === "fullscreen";

  // A frame whose color scheme differs from the one around it is painted, instead of being transparent.
  useEffect(() => {
    document.documentElement.style.colorScheme = host.theme ?? "light dark";
  }, [host.theme]);

  const { top = 0, right = 0, bottom = 0, left = 0 } = host.safeAreaInsets ?? {};

  return (
    <div
      className={cn(fullscreen && "h-dvh overflow-auto")}
      style={{ padding: `${top}px ${right}px ${bottom}px ${left}px` }}
    >
      <main
        className={cn(
          "flex flex-col gap-3 bg-background p-3 text-sm text-foreground scheme-dark",
          fullscreen ? "min-h-full" : "rounded-xl border",
        )}
      >
        <header className="flex items-center justify-between gap-3 px-1">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Arruda Cash</p>
            {result.status === "ready" && result.data.title && (
              <h1 className="font-heading text-lg font-medium">{result.data.title}</h1>
            )}
          </div>
          {host.availableDisplayModes?.includes("fullscreen") && (
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label={fullscreen ? "Sair da tela cheia" : "Ver em tela cheia"}
              onClick={() => void toggleFullscreen()}
            >
              {fullscreen ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
            </Button>
          )}
        </header>
        {result.status === "loading" && (
          <div role="status" aria-label="Carregando">
            <Skeleton className="h-40" />
          </div>
        )}
        {result.status === "error" && (
          <p role="alert" className="rounded-xl border bg-card p-4 text-muted-foreground">
            Não foi possível montar o painel.
          </p>
        )}
        {result.status === "ready" && <Blocks data={result.data} />}
      </main>
    </div>
  );
}

function Blocks({ data }: { data: ViewData }) {
  return (
    <div className="flex flex-wrap gap-3">
      {data.blocks.map((block, index) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: the blocks of a view never change.
          key={index}
          className={cn("min-w-0", block.kind === "totals" ? "flex-1 basis-64" : "basis-full")}
        >
          <Block block={block} currentMonth={data.currentMonth} />
        </div>
      ))}
    </div>
  );
}

function Block({ block, currentMonth }: { block: ViewBlock; currentMonth: string }) {
  switch (block.kind) {
    case "totals":
      return <TotalsView block={block} />;
    case "spending_by_month":
      return <SpendingByMonthView block={block} />;
    case "commitments_by_month":
      return <CommitmentsByMonthView block={block} currentMonth={currentMonth} />;
    case "breakdown":
      return <BreakdownView block={block} />;
    case "transactions":
      return <TransactionsView block={block} />;
  }
}
