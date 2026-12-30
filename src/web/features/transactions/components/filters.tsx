import type { Bank } from "@/features/accounts/lib/accounts";
import type { Category } from "@/features/categories/lib/categories";
import type { Search } from "../hooks/use-search";
import { AccountSelect } from "./account-select";
import { CategorySelect } from "./category-select";
import { ReviewReasonSelect } from "./review-reason-select";
import { TypeSelect } from "./type-select";

interface FiltersProps {
  search: Search;
  banks: Bank[];
  categories: Category[];
}

export function Filters({ search, banks, categories }: FiltersProps) {
  return (
    <>
      {search.search.view === "review" && (
        <ReviewReasonSelect
          reason={search.search.reviewReason}
          onChange={search.setReviewReason}
          aria-label="Motivo"
          className="w-40"
        />
      )}
      {search.search.view !== "ignored" && (
        <>
          <TypeSelect
            type={search.search.type}
            onChange={search.setType}
            aria-label="Tipo"
            className="w-36"
          />
          <CategorySelect
            categories={categories}
            category={search.search.category}
            onChange={search.setCategory}
            aria-label="Categoria"
            className="w-44"
          />
        </>
      )}
      <AccountSelect
        banks={banks}
        accountId={search.search.accountId}
        onChange={search.setAccountId}
        aria-label="Conta"
        className="w-48"
      />
    </>
  );
}
