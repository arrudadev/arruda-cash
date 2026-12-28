import { ChevronRight } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/global/components/ui/table";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { plural } from "@/global/lib/plural";
import type { Category } from "../lib/categories";
import { ColorDot } from "./color-dot";

interface CategoryListProps {
  categories: Category[];
  onEdit: (category: Category) => void;
}

export function CategoryList({ categories, onEdit }: CategoryListProps) {
  const isMobile = useIsMobile();

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      {isMobile ? (
        <ul>
          {categories.map((category) => (
            <li
              key={category.id}
              className="relative flex min-h-13 items-center gap-3 border-t px-4 first:border-t-0"
            >
              <OpenButton category={category} onEdit={onEdit} />
              <Chevron />
            </li>
          ))}
        </ul>
      ) : (
        <Table className="table-fixed">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-4 text-muted-foreground">Categoria</TableHead>
              <TableHead className="w-12 px-4">
                <span className="sr-only">Abrir</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {categories.map((category) => (
              <TableRow key={category.id} className="relative h-13">
                <TableCell className="px-4">
                  <OpenButton category={category} onEdit={onEdit} />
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
  );
}

// Its `after` covers the row.
function OpenButton({
  category,
  onEdit,
}: Pick<CategoryListProps, "onEdit"> & { category: Category }) {
  return (
    <button
      type="button"
      onClick={() => onEdit(category)}
      className="flex w-full min-w-0 flex-1 items-center gap-3 text-left text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
    >
      <ColorDot color={category.color} />
      <span className="truncate">{category.name}</span>
    </button>
  );
}

function Chevron() {
  return <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />;
}
