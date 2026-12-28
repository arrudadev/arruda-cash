import { Search as SearchIcon } from "lucide-react";
import type { Bank } from "@/features/accounts/lib/accounts";
import type { Category } from "@/features/categories/lib/categories";
import { Input } from "@/global/components/ui/input";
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
      <div className="relative">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={search.text}
          onChange={(event) => search.setText(event.target.value)}
          maxLength={maxTextLength}
          placeholder="Buscar"
          aria-label="Buscar na descrição"
          autoComplete="off"
          className="w-56 pl-9"
        />
      </div>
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
