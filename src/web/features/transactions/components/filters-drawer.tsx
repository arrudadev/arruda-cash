import { ListFilter } from "lucide-react";
import { useId, useState } from "react";
import type { Bank } from "@/features/accounts/lib/accounts";
import type { Category } from "@/features/categories/lib/categories";
import { SidePanel } from "@/global/components/side-panel";
import { SortSelect } from "@/global/components/sort-select";
import { Badge } from "@/global/components/ui/badge";
import { Button } from "@/global/components/ui/button";
import { Field, FieldLabel } from "@/global/components/ui/field";
import { Input } from "@/global/components/ui/input";
import { plural } from "@/global/lib/plural";
import type { Search } from "../hooks/use-search";
import { maxTextLength, sortColumns } from "../lib/transactions";
import { AccountSelect } from "./account-select";
import { CategorySelect } from "./category-select";

interface FiltersDrawerProps {
  search: Search;
  banks: Bank[];
  categories: Category[];
  /** `undefined` while the filters are being applied. */
  total: number | undefined;
}

export function FiltersDrawer({ search, banks, categories, total }: FiltersDrawerProps) {
  const [open, setOpen] = useState(false);
  const textId = useId();
  const categoryId = useId();
  const accountId = useId();
  const sortId = useId();
  const { view, category, accountId: filteredAccount, sort } = search.search;
  const byCategory = view !== "ignored";
  const { category: categorySort, ...otherSorts } = sortColumns;
  const active = [search.text.trim(), byCategory && category, filteredAccount].filter(
    Boolean,
  ).length;

  return (
    <>
      <Button variant={active ? "outline" : "ghost"} size="icon" onClick={() => setOpen(true)}>
        {/* The number takes the place of the icon because the header has no space for both. */}
        {active ? (
          <Badge aria-hidden variant="secondary">
            {active}
          </Badge>
        ) : (
          <ListFilter aria-hidden />
        )}
        <span className="sr-only">
          Filtrar{active > 0 && `, ${plural(active, "ativo", "ativos")}`}
        </span>
      </Button>
      <SidePanel
        open={open}
        onOpenChange={setOpen}
        title="Filtrar lançamentos"
        onSubmit={() => setOpen(false)}
        footer={
          <>
            <Button variant="outline" disabled={!active} onClick={search.clearFilters}>
              Limpar filtros
            </Button>
            <Button type="submit">
              Ver {total === undefined ? "lançamentos" : plural(total, "lançamento", "lançamentos")}
            </Button>
          </>
        }
      >
        <Field>
          <FieldLabel htmlFor={textId}>Descrição</FieldLabel>
          <Input
            id={textId}
            type="search"
            value={search.text}
            onChange={(event) => search.setText(event.target.value)}
            maxLength={maxTextLength}
            placeholder="Buscar"
            autoComplete="off"
          />
        </Field>
        {byCategory && (
          <Field>
            <FieldLabel htmlFor={categoryId}>Categoria</FieldLabel>
            <CategorySelect
              id={categoryId}
              categories={categories}
              category={category}
              onChange={search.setCategory}
              className="w-full"
            />
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor={accountId}>Conta</FieldLabel>
          <AccountSelect
            id={accountId}
            banks={banks}
            accountId={filteredAccount}
            onChange={search.setAccountId}
            className="w-full"
          />
        </Field>
        {/* Not a filter, so it is not counted nor cleared. */}
        <Field>
          <FieldLabel htmlFor={sortId}>Ordenar</FieldLabel>
          <SortSelect
            id={sortId}
            columns={byCategory ? sortColumns : otherSorts}
            sort={sort}
            onChange={search.setSort}
            defaultLabel="Mais recentes"
            className="w-full"
          />
        </Field>
      </SidePanel>
    </>
  );
}
