import { SlidersHorizontal } from "lucide-react";
import { useId, useState } from "react";
import type { Bank } from "@/features/accounts/lib/accounts";
import { SidePanel } from "@/global/components/side-panel";
import { Badge } from "@/global/components/ui/badge";
import { Button } from "@/global/components/ui/button";
import { Field, FieldLabel } from "@/global/components/ui/field";
import { Input } from "@/global/components/ui/input";
import { plural } from "@/global/lib/plural";
import type { Search } from "../hooks/use-search";
import { maxTextLength } from "../lib/transactions";
import { AccountSelect } from "./account-select";

interface FiltersDrawerProps {
  search: Search;
  banks: Bank[];
  /** `undefined` while the filters are being applied. */
  total: number | undefined;
}

export function FiltersDrawer({ search, banks, total }: FiltersDrawerProps) {
  const [open, setOpen] = useState(false);
  const textId = useId();
  const accountId = useId();
  const active = [search.text.trim(), search.search.accountId].filter(Boolean).length;

  return (
    <>
      <Button variant="outline" className="max-md:px-3" onClick={() => setOpen(true)}>
        {/* The number takes the place of the icon because the row has no space for both on a phone. */}
        {active ? (
          <Badge aria-hidden variant="secondary">
            {active}
          </Badge>
        ) : (
          <SlidersHorizontal aria-hidden />
        )}
        Filtrar
        {active > 0 && <span className="sr-only">, {plural(active, "ativo", "ativos")}</span>}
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
        <Field>
          <FieldLabel htmlFor={accountId}>Conta</FieldLabel>
          <AccountSelect
            id={accountId}
            banks={banks}
            accountId={search.search.accountId}
            onChange={search.setAccountId}
            className="w-full"
          />
        </Field>
      </SidePanel>
    </>
  );
}
