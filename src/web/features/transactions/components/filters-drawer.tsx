import { ListFilter } from "lucide-react";
import { useId, useState } from "react";
import type { Bank } from "@/features/accounts/lib/accounts";
import type { Category } from "@/features/categories/lib/categories";
import { SidePanel } from "@/global/components/side-panel";
import { SortSelect } from "@/global/components/sort-select";
import { Badge } from "@/global/components/ui/badge";
import { Button } from "@/global/components/ui/button";
import { Field, FieldLabel } from "@/global/components/ui/field";
import { plural } from "@/global/lib/plural";
import type { Search } from "../hooks/use-search";
import { sortColumns } from "../lib/transactions";
import { AccountSelect } from "./account-select";
import { CategorySelect } from "./category-select";
import { ReviewReasonSelect } from "./review-reason-select";
import { TypeSelect } from "./type-select";

interface FiltersDrawerProps {
  search: Search;
  banks: Bank[];
  categories: Category[];
  /** `undefined` while the filters are being applied. */
  total: number | undefined;
}

export function FiltersDrawer({ search, banks, categories, total }: FiltersDrawerProps) {
  const [open, setOpen] = useState(false);
  const reasonId = useId();
  const typeId = useId();
  const categoryId = useId();
  const accountId = useId();
  const sortId = useId();
  const { view, reviewReason, category, type, accountId: filteredAccount, sort } = search.search;
  const byCategory = view !== "ignored";
  const { category: categorySort, ...otherSorts } = sortColumns;
  const active = [reviewReason, byCategory && type, byCategory && category, filteredAccount].filter(
    Boolean,
  ).length;

  return (
    <>
      <Button variant="outline" size="icon" onClick={() => setOpen(true)}>
        {/* The number takes the place of the icon, so that the button keeps the width of the others beside a search. */}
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
        {view === "review" && (
          <Field>
            <FieldLabel htmlFor={reasonId}>Motivo</FieldLabel>
            <ReviewReasonSelect
              id={reasonId}
              reason={reviewReason}
              onChange={search.setReviewReason}
              className="w-full"
            />
          </Field>
        )}
        {byCategory && (
          <>
            <Field>
              <FieldLabel htmlFor={typeId}>Tipo</FieldLabel>
              <TypeSelect id={typeId} type={type} onChange={search.setType} className="w-full" />
            </Field>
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
          </>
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
