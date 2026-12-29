export interface Sort<Key extends string = string> {
  key: Key;
  direction: "asc" | "desc";
}

export interface SortOption {
  label: string;
  /** Starts from the highest, and is named as more or less of the label. */
  numeric?: boolean;
}

export interface SortColumn<Item> extends SortOption {
  value: (item: Item) => string | number;
}

export function firstDirection({ numeric }: SortOption): Sort["direction"] {
  return numeric ? "desc" : "asc";
}

export function otherDirection(direction: Sort["direction"]): Sort["direction"] {
  return direction === "asc" ? "desc" : "asc";
}

/** What a click on a column does: sorts by it, then inverts, then goes back to the order of the list. */
export function nextSort<Key extends string>(
  sort: Sort<Key> | undefined,
  key: Key,
  column: SortOption,
): Sort<Key> | undefined {
  const first = firstDirection(column);
  if (sort?.key !== key) {
    return { key, direction: first };
  }
  return sort.direction === first ? { key, direction: otherDirection(first) } : undefined;
}

const collator = new Intl.Collator("pt-BR", { numeric: true });

/** Empty texts are last in both directions, and ties keep the order they came in. */
export function sortBy<Item>(
  items: Item[],
  value: SortColumn<Item>["value"],
  direction: Sort["direction"],
) {
  const sign = direction === "asc" ? 1 : -1;
  return items.toSorted((a, b) => {
    const left = value(a);
    const right = value(b);
    if (left === "" || right === "") {
      return Number(left === "") - Number(right === "");
    }
    return (
      sign *
      (typeof left === "number" && typeof right === "number"
        ? left - right
        : collator.compare(String(left), String(right)))
    );
  });
}
