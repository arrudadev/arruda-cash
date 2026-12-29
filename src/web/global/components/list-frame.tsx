import { SearchX } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyPage } from "@/global/components/empty-page";
import { SearchField } from "@/global/components/search-field";
import { SortSelect } from "@/global/components/sort-select";
import { Button } from "@/global/components/ui/button";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import type { ListView } from "@/global/hooks/use-list-view";

interface ListFrameProps<Item, Key extends string> {
  view: ListView<Item, Key>;
  searchLabel: string;
  notFoundTitle: string;
  /** The list, when the search finds something. */
  children: ReactNode;
}

export function ListFrame<Item, Key extends string>({
  view,
  searchLabel,
  notFoundTitle,
  children,
}: ListFrameProps<Item, Key>) {
  const isMobile = useIsMobile();

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <search className="flex items-center gap-3">
        <SearchField
          value={view.text}
          onChange={view.setText}
          aria-label={searchLabel}
          className="max-md:flex-1 md:w-56"
        />
        {isMobile && (
          <SortSelect
            columns={view.columns}
            sort={view.sort}
            onChange={view.setSort}
            className="w-44"
          />
        )}
      </search>
      {view.shown.length ? (
        children
      ) : (
        <EmptyPage icon={SearchX} title={notFoundTitle} description="Nada combina com a sua busca.">
          <Button variant="outline" onClick={() => view.setText("")}>
            Limpar busca
          </Button>
        </EmptyPage>
      )}
    </div>
  );
}
