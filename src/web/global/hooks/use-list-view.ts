import { useState } from "react";
import { useSearchParams } from "react-router";
import { normalizeText } from "@/global/lib/normalize-text";
import { nextSort, type Sort, type SortColumn, sortBy } from "@/global/lib/sort";

interface ListViewOptions<Item, Key extends string> {
  /** In the order of the list when it is not sorted. */
  items: Item[];
  /** What the search looks into. */
  searchedTexts: (item: Item) => string[];
  columns: Record<Key, SortColumn<Item>>;
}

/**
 * What a list that is all in the browser shows. The sort is in the address. The search is not, because it may be
 * personal.
 */
export function useListView<Item, Key extends string>({
  items,
  searchedTexts,
  columns,
}: ListViewOptions<Item, Key>) {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState("");

  // The address may have been typed.
  const key = params.get("sort");
  const direction = params.get("order");
  const sort: Sort<Key> | undefined =
    key && Object.hasOwn(columns, key) && (direction === "asc" || direction === "desc")
      ? { key: key as Key, direction }
      : undefined;

  const query = normalizeText(text.trim());
  const found = query
    ? items.filter((item) =>
        searchedTexts(item).some((searched) => normalizeText(searched).includes(query)),
      )
    : items;
  const shown = sort ? sortBy(found, columns[sort.key].value, sort.direction) : found;

  function setSort(next: Sort<Key> | undefined) {
    setParams((current) => {
      const changed = new URLSearchParams(current);
      if (next) {
        changed.set("sort", next.key);
        changed.set("order", next.direction);
      } else {
        changed.delete("sort");
        changed.delete("order");
      }
      return changed;
    });
  }

  return {
    text,
    setText,
    columns,
    sort,
    setSort,
    toggleSort: (column: Key) => setSort(nextSort(sort, column, columns[column])),
    directionOf: (column: Key) => (sort?.key === column ? sort.direction : undefined),
    shown,
  };
}

export type ListView<Item, Key extends string> = ReturnType<typeof useListView<Item, Key>>;
