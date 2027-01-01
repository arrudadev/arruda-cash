import { CalendarIcon, ChevronRight } from "lucide-react";
import { useState } from "react";
import { formatMonth } from "@/global/lib/dates";
import { useImportStart } from "../hooks/use-import-start";
import { ImportStartPanel } from "./import-start-panel";

export function ImportStart() {
  const start = useImportStart();
  const [open, setOpen] = useState(false);

  const current = () => {
    if (!start.data) {
      return start.isError ? "Não foi possível carregar" : "Carregando…";
    }
    return start.data.month ? formatMonth(start.data.month) : "Tudo o que os bancos enviam";
  };

  return (
    <>
      <button
        type="button"
        disabled={!start.data}
        onClick={() => setOpen(true)}
        className="flex h-16 shrink-0 items-center gap-3 rounded-xl border bg-card px-4 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <CalendarIcon aria-hidden className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
          <span className="truncate font-medium">Importar a partir de</span>
          <span className="truncate text-muted-foreground">{current()}</span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>
      <ImportStartPanel
        saved={start.data?.month ?? null}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
