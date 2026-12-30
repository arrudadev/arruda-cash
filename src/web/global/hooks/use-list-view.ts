import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { type PageSize, usePageSize } from "@/global/hooks/use-page-size";
import { normalizeText } from "@/global/lib/normalize-text";
import { pageCount } from "@/global/lib/page-count";
import { nextSort, type Sort, type SortColumn, sortBy } from "@/global/lib/sort";

type Param = "page" | "sort" | "order";

function toQuery(text: string) {
  return normalizeText(text.trim());
}

interface ListViewOptions<Item, Key extends string> {
  items: Item[];
  searchedTexts: (item: Item) => string[];
  columns: Record<Key, SortColumn<Item>>;
  /** While the items are not the ones of the address, whose page cannot be checked against them. */
  waiting?: boolean;
}

export function useListView<Item, Key extends string>({
  items,
  searchedTexts,
  columns,
  waiting = false,
}: ListViewOptions<Item, Key>) {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState("");
  const [pageSize, setPageSize] = usePageSize();

  // The address may have been typed.
  const key = params.get("sort");
  const direction = params.get("order");
  const sort: Sort<Key> | undefined =
    key && Object.hasOwn(columns, key) && (direction === "asc" || direction === "desc")
      ? { key: key as Key, direction }
      : undefined;
  const asked = Number(params.get("page"));
  const askedPage = Number.isSafeInteger(asked) && asked > 0 ? asked : 1;

  const query = toQuery(text);
  const found = query
    ? items.filter((item) =>
        searchedTexts(item).some((searched) => normalizeText(searched).includes(query)),
      )
    : items;
  const sorted = sort ? sortBy(found, columns[sort.key].value, sort.direction) : found;
  const lastPage = pageCount(sorted.length, pageSize);
  const page = Math.min(askedPage, lastPage);
  const shown = sorted.slice((page - 1) * pageSize, page * pageSize);

  function change(changes: Partial<Record<Param, string>>, options?: { replace: boolean }) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("page");
      for (const [name, value] of Object.entries(changes)) {
        if (value) {
          next.set(name, value);
        } else {
          next.delete(name);
        }
      }
      return next;
    }, options);
  }

  function setPage(value: number, options?: { replace: boolean }) {
    change({ ...(value > 1 && { page: String(value) }) }, options);
  }

  function firstPage() {
    if (askedPage > 1) {
      setPage(1, { replace: true });
    }
  }

  // A new search or size is rendered before the address loses its page, and correcting it then would take the place
  // of going back to the first one.
  const corrected = useRef<string>(undefined);
  const correctAddress = useEffectEvent(
    (asked: number, last: number, chosen: string, stale: boolean) => {
      const isNewChoice = corrected.current !== undefined && corrected.current !== chosen;
      corrected.current = chosen;
      if (!stale && !isNewChoice && asked > last) {
        setPage(last, { replace: true });
      }
    },
  );
  useEffect(
    () => correctAddress(askedPage, lastPage, `${pageSize} ${query}`, waiting),
    [askedPage, lastPage, pageSize, query, waiting],
  );

  function setSort(next: Sort<Key> | undefined) {
    change({ sort: next?.key ?? "", order: next?.direction ?? "" });
  }

  return {
    text,
    setText: (value: string) => {
      setText(value);
      if (toQuery(value) !== query) {
        firstPage();
      }
    },
    columns,
    sort,
    setSort,
    toggleSort: (column: Key) => setSort(nextSort(sort, column, columns[column])),
    directionOf: (column: Key) => (sort?.key === column ? sort.direction : undefined),
    shown,
    /** Of every page. */
    found: sorted,
    searching: !!query,
    total: sorted.length,
    page,
    setPage,
    pageSize,
    setPageSize: (size: PageSize) => {
      setPageSize(size);
      firstPage();
    },
  };
}

export type ListView<Item, Key extends string> = ReturnType<typeof useListView<Item, Key>>;
