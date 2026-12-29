import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/global/components/ui/button";
import { pageCount } from "@/global/lib/page-count";
import { plural } from "@/global/lib/plural";

interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  /** What is counted, in the singular and in the plural. */
  noun: [one: string, many: string];
  onChange: (page: number) => void;
}

export function Pagination({ page, pageSize, total, noun, onChange }: PaginationProps) {
  const pages = pageCount(total, pageSize);
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  function go(next: number) {
    window.scrollTo({ top: 0 });
    onChange(next);
  }

  return (
    <nav
      aria-label="Paginação"
      className="flex flex-col items-center justify-between gap-3 text-sm text-muted-foreground md:flex-row"
    >
      <p>
        {first} a {last} de {plural(total, ...noun)}
      </p>
      {pages > 1 && (
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="icon"
            aria-label="Página anterior"
            disabled={page === 1}
            onClick={() => go(page - 1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <p>
            Página {page} de {pages}
          </p>
          <Button
            variant="outline"
            size="icon"
            aria-label="Próxima página"
            disabled={page === pages}
            onClick={() => go(page + 1)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      )}
    </nav>
  );
}
