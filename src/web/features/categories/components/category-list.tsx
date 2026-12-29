import { ChevronRight } from "lucide-react";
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
import { plural } from "@/global/lib/plural";
import type { SortColumn } from "@/global/lib/sort";
import type { Category } from "../lib/categories";
import { ColorDot } from "./color-dot";

interface CategoryListProps {
  categories: Category[];
  onEdit: (category: Category) => void;
}

const columns = {
  name: { label: "Nome", value: ({ name }) => name },
  transactions: {
    label: "Lançamentos",
    numeric: true,
    value: ({ transactionCount }) => transactionCount,
  },
} satisfies Record<string, SortColumn<Category>>;

export function CategoryList({ categories, onEdit }: CategoryListProps) {
  const isMobile = useIsMobile();
  const view = useListView({
    items: categories,
    searchedTexts: ({ name }) => [name],
    columns,
  });

  return (
    <ListFrame
      view={view}
      searchLabel="Buscar categoria"
      notFoundTitle="Nenhuma categoria encontrada"
    >
      <div className="overflow-hidden rounded-xl border bg-card">
        {isMobile ? (
          <ul>
            {view.shown.map((category) => (
              <li
                key={category.id}
                className="relative flex min-h-16 items-center gap-3 border-t px-4 py-3 first:border-t-0"
              >
                <ColorDot color={category.color} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <OpenButton category={category} onEdit={onEdit} />
                  <span className="text-sm text-muted-foreground">
                    {category.transactionCount
                      ? plural(category.transactionCount, "lançamento", "lançamentos")
                      : "Nenhum lançamento"}
                  </span>
                </div>
                <Chevron />
              </li>
            ))}
          </ul>
        ) : (
          <Table className="table-fixed">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <SortableHead
                  direction={view.directionOf("name")}
                  onSort={() => view.toggleSort("name")}
                >
                  Categoria
                </SortableHead>
                <SortableHead
                  direction={view.directionOf("transactions")}
                  onSort={() => view.toggleSort("transactions")}
                  className="w-36 text-right"
                >
                  Lançamentos
                </SortableHead>
                <TableHead className="w-12 px-4">
                  <span className="sr-only">Abrir</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.shown.map((category) => (
                <TableRow key={category.id} className="relative h-13">
                  <TableCell className="px-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <ColorDot color={category.color} />
                      <OpenButton category={category} onEdit={onEdit} />
                    </div>
                  </TableCell>
                  <TableCell className="px-4 text-right text-muted-foreground tabular-nums">
                    {category.transactionCount}
                  </TableCell>
                  <TableCell className="px-4">
                    <Chevron />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <p className="border-t px-4 py-3 text-sm text-muted-foreground">
          {plural(categories.length, "categoria", "categorias")}
        </p>
      </div>
    </ListFrame>
  );
}

function OpenButton({
  category,
  onEdit,
}: Pick<CategoryListProps, "onEdit"> & { category: Category }) {
  return (
    <button
      type="button"
      onClick={() => onEdit(category)}
      className="truncate text-left text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
    >
      {category.name}
    </button>
  );
}

function Chevron() {
  return <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />;
}
