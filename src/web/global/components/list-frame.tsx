import { SearchX } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { EmptyPage } from "@/global/components/empty-page";
import { ListToolbar } from "@/global/components/list-toolbar";
import { Pagination } from "@/global/components/pagination";
import { SortSelect } from "@/global/components/sort-select";
import { Button } from "@/global/components/ui/button";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import type { ListView } from "@/global/hooks/use-list-view";

interface ListFrameProps<Item, Key extends string> {
  view: ListView<Item, Key>;
  searchLabel: string;
  notFoundTitle: string;
  noun: [one: string, many: string];
  /** Not shown on mobile, where the toolbar has no room for it. */
  hint?: string;
  /** In place of the list, when there is nothing to search in. */
  placeholder?: ReactNode;
  children: ReactNode;
}

export function ListFrame<Item, Key extends string>({
  view,
  searchLabel,
  notFoundTitle,
  noun,
  hint,
  placeholder,
  children,
}: ListFrameProps<Item, Key>) {
  const isMobile = useIsMobile();
  const searchField = useRef<HTMLInputElement>(null);

  function clearSearch() {
    view.setText("");
    // The button that was clicked leaves the page with the focus.
    searchField.current?.focus();
  }

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <ListToolbar
        ref={searchField}
        value={view.text}
        onChange={view.setText}
        searchLabel={searchLabel}
      >
        {isMobile ? (
          <SortSelect iconOnly columns={view.columns} sort={view.sort} onChange={view.setSort} />
        ) : (
          hint && (
            <p className="ml-auto min-w-48 flex-1 text-right text-sm leading-tight text-muted-foreground">
              {hint}
            </p>
          )
        )}
      </ListToolbar>
      {placeholder ??
        (view.total ? (
          <>
            {children}
            <Pagination
              page={view.page}
              pageSize={view.pageSize}
              total={view.total}
              noun={noun}
              onChange={view.setPage}
              onPageSizeChange={view.setPageSize}
            />
          </>
        ) : (
          <EmptyPage
            icon={SearchX}
            title={notFoundTitle}
            description="Nada combina com a sua busca."
          >
            <Button variant="outline" onClick={clearSearch}>
              Limpar busca
            </Button>
          </EmptyPage>
        ))}
    </div>
  );
}
