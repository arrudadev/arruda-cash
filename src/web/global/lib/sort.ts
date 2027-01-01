export interface Sort<Key extends string = string> {
  key: Key;
  direction: "asc" | "desc";
}

export interface SortOption {
  label: string;
  numeric?: boolean;
  /** For when "A a Z" or "Mais ..." do not fit what the column holds. */
  labels?: Record<Sort["direction"], string>;
  /** The direction in which the list already is when no sort is chosen, if it goes by this column then. */
  defaultDirection?: Sort["direction"];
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

export function nextSort<Key extends string>(
  sort: Sort<Key> | undefined,
  key: Key,
  column: SortOption,
): Sort<Key> | undefined {
  // The list is already in one direction of it, so there is only the other one to ask for.
  if (column.defaultDirection) {
    return sort ? undefined : { key, direction: otherDirection(column.defaultDirection) };
  }
  const first = firstDirection(column);
  if (sort?.key !== key) {
    return { key, direction: first };
  }
  return sort.direction === first ? { key, direction: otherDirection(first) } : undefined;
}

const collator = new Intl.Collator("pt-BR", { numeric: true });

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
