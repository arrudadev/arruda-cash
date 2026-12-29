import type { Bank } from "@/features/accounts/lib/accounts";
import type { Category } from "@/features/categories/lib/categories";
import { SearchField } from "@/global/components/search-field";
import type { Search } from "../hooks/use-search";
import { maxTextLength } from "../lib/transactions";
import { AccountSelect } from "./account-select";
import { CategorySelect } from "./category-select";

interface FiltersProps {
  search: Search;
  banks: Bank[];
  categories: Category[];
}

export function Filters({ search, banks, categories }: FiltersProps) {
  return (
    <search className="flex flex-wrap items-center gap-3">
      <SearchField
        value={search.text}
        onChange={search.setText}
        maxLength={maxTextLength}
        aria-label="Buscar na descrição"
        className="w-56"
      />
      {search.search.view !== "ignored" && (
        <CategorySelect
          categories={categories}
          category={search.search.category}
          onChange={search.setCategory}
          aria-label="Categoria"
          className="w-48"
        />
      )}
      <AccountSelect
        banks={banks}
        accountId={search.search.accountId}
        onChange={search.setAccountId}
        aria-label="Conta"
        className="w-48"
      />
    </search>
  );
}
