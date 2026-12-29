import { useState } from "react";

export const pageSizes = [25, 50, 100] as const;

export type PageSize = (typeof pageSizes)[number];

const storageKey = "pageSize";

// The storage of the browser throws when it is blocked or full. The choice then lasts only while its list is shown.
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

/** One choice for all the lists that offer it, remembered on the device. */
export function usePageSize() {
  const [pageSize, setPageSize] = useState(storedPageSize);

  function change(size: PageSize) {
    storePageSize(size);
    setPageSize(size);
  }

  return [pageSize, change] as const;
}
