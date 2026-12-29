import { useState } from "react";
import { normalizeText } from "@/global/lib/normalize-text";

interface ListViewOptions<Item> {
  items: Item[];
  /** What the search looks into. */
  searchedTexts: (item: Item) => string[];
}

/** What a list that is all in the browser shows. The search is not in the address, because it may be personal. */
export function useListView<Item>({ items, searchedTexts }: ListViewOptions<Item>) {
  const [text, setText] = useState("");
  const query = normalizeText(text.trim());
  const found = query
    ? items.filter((item) =>
        searchedTexts(item).some((searched) => normalizeText(searched).includes(query)),
      )
    : items;

  return { text, setText, shown: found };
}

export type ListView<Item> = ReturnType<typeof useListView<Item>>;
