import { useState } from "react";

export const pageSizes = [25, 50, 100] as const;

export type PageSize = (typeof pageSizes)[number];

const storageKey = "pageSize";

// The storage of the browser throws when it is blocked or full. The choice then lasts only while the page is open.
function storedPageSize(): PageSize {
  try {
    const stored = localStorage.getItem(storageKey);
    return pageSizes.find((size) => String(size) === stored) ?? pageSizes[0];
  } catch {
    return pageSizes[0];
  }
}

function storePageSize(size: PageSize) {
  try {
    localStorage.setItem(storageKey, String(size));
  } catch {}
}

/** How many items a page of a list has, which is one choice for the whole app, remembered on the device. */
export function usePageSize() {
  const [pageSize, setPageSize] = useState(storedPageSize);

  function change(size: PageSize) {
    storePageSize(size);
    setPageSize(size);
  }

  return [pageSize, change] as const;
}
