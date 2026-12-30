import { ArrowRight, ChevronRight, EyeOff } from "lucide-react";
import { ColorDot } from "@/features/categories/components/color-dot";
import type { Category } from "@/features/categories/lib/categories";
import { ignoredReasons } from "@/features/transactions/lib/transactions";
import { ListFrame } from "@/global/components/list-frame";
import { SortableHead } from "@/global/components/sortable-head";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/global/components/ui/table";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { useListView } from "@/global/hooks/use-list-view";
import type { SortColumn } from "@/global/lib/sort";
import type { Rule } from "../lib/rules";

interface RuleListProps {
  rules: Rule[];
  categories: Category[];
  onEdit: (rule: Rule) => void;
}

export function RuleList({ rules, categories, onEdit }: RuleListProps) {
  const isMobile = useIsMobile();
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const categoryOf = ({ categoryId }: Rule) => categoryById.get(categoryId ?? "");
  const resultOf = (rule: Rule) =>
    rule.ignoredReason
      ? `Não contar, ${ignoredReasons[rule.ignoredReason].toLowerCase()}`
      : (categoryOf(rule)?.name ?? "");
  const columns = {
    text: { label: "Texto", value: ({ text }) => text },
    result: {
      label: "Resultado",
      value: (rule) => (rule.ignoredReason ? "Não contar" : (categoryOf(rule)?.name ?? "")),
    },
    reason: {
      label: "Motivo",
      value: ({ ignoredReason }) => (ignoredReason ? ignoredReasons[ignoredReason] : ""),
    },
    transactions: {
      label: "Lançamentos",
      numeric: true,
      value: ({ transactionCount }) => transactionCount,
    },
  } satisfies Record<string, SortColumn<Rule>>;
  const view = useListView({
    items: rules,
    searchedTexts: (rule) => [rule.text, resultOf(rule)],
    columns,
  });

  return (
    <ListFrame
      view={view}
      searchLabel="Buscar regra"
      notFoundTitle="Nenhuma regra encontrada"
      noun={["regra", "regras"]}
      hint="Se duas regras servirem, vale a de texto mais longo."
    >
      <div className="overflow-hidden rounded-xl border bg-card">
        {isMobile ? (
          <ul>
            {view.shown.map((rule) => {
              const category = categoryOf(rule);
              return (
                <li
                  key={rule.id}
                  className="relative flex min-h-16 items-center gap-3 border-t px-4 py-3 first:border-t-0"
                >
                  <ResultIcon rule={rule} category={category} />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <OpenButton rule={rule} onEdit={onEdit} />
                    <span className="truncate text-sm text-muted-foreground">{resultOf(rule)}</span>
                  </div>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {rule.transactionCount}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <Table className="table-fixed">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <SortableHead
                  direction={view.directionOf("text")}
                  onSort={() => view.toggleSort("text")}
                  className="pr-0 xl:pr-4 max-lg:[&_span]:text-left max-lg:[&_span]:whitespace-normal"
                >
                  Quando a descrição contém
                </SortableHead>
                <TableHead className="w-6 px-1 max-lg:hidden xl:w-8 xl:px-2">
                  <span className="sr-only">Então</span>
                </TableHead>
                <SortableHead
                  direction={view.directionOf("result")}
                  onSort={() => view.toggleSort("result")}
                  className="w-40 px-2 lg:w-36 xl:w-40 xl:px-4"
                >
                  Resultado
                </SortableHead>
                <SortableHead
                  direction={view.directionOf("reason")}
                  onSort={() => view.toggleSort("reason")}
                  className="w-40 px-2 max-lg:hidden xl:w-44 xl:px-4"
                >
                  Motivo
                </SortableHead>
                <SortableHead
                  direction={view.directionOf("transactions")}
                  onSort={() => view.toggleSort("transactions")}
                  className="w-32 px-2 text-right xl:w-36 xl:px-4"
                >
                  Lançamentos
                </SortableHead>
                <TableHead className="w-10 px-0 max-lg:hidden xl:w-12 xl:px-4">
                  <span className="sr-only">Abrir</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.shown.map((rule) => {
                const category = categoryOf(rule);
                return (
                  <TableRow key={rule.id} className="relative h-13">
                    <TableCell className="pr-0 pl-4 xl:pr-4">
                      <div className="flex min-w-0">
                        <OpenButton rule={rule} onEdit={onEdit} />
                      </div>
                    </TableCell>
                    <TableCell className="px-1 max-lg:hidden xl:px-2">
                      <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
                    </TableCell>
                    <TableCell className="px-2 xl:px-4">
                      <div className="flex min-w-0 items-center gap-2">
                        <ResultIcon rule={rule} category={category} />
                        {rule.ignoredReason ? (
                          <div className="min-w-0 text-muted-foreground">
                            <span className="block truncate">Não contar</span>
                            <span className="block truncate text-xs lg:hidden">
                              {ignoredReasons[rule.ignoredReason]}
                            </span>
                          </div>
                        ) : (
                          <span className="truncate">{category?.name}</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="truncate px-2 text-muted-foreground max-lg:hidden xl:px-4">
                      {rule.ignoredReason && ignoredReasons[rule.ignoredReason]}
                    </TableCell>
                    <TableCell className="px-2 text-right text-muted-foreground tabular-nums xl:px-4">
                      {rule.transactionCount}
                    </TableCell>
                    <TableCell className="px-0 max-lg:hidden xl:px-4">
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>
    </ListFrame>
  );
}

function ResultIcon({ rule, category }: { rule: Rule; category: Category | undefined }) {
  return (
    <span className="flex size-4 shrink-0 items-center justify-center">
      {rule.ignoredReason ? (
        <EyeOff aria-hidden className="size-4 text-muted-foreground" />
      ) : (
        category && <ColorDot color={category.color} />
      )}
    </span>
  );
}

function OpenButton({ rule, onEdit }: Pick<RuleListProps, "onEdit"> & { rule: Rule }) {
  return (
    <button
      type="button"
      onClick={() => onEdit(rule)}
      className="truncate text-left text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
    >
      {rule.text}
    </button>
  );
}
