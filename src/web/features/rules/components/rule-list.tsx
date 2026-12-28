import { ArrowRight, ChevronRight, EyeOff } from "lucide-react";
import { ColorDot } from "@/features/categories/components/color-dot";
import type { Category } from "@/features/categories/lib/categories";
import { ignoredReasons } from "@/features/transactions/lib/transactions";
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
import type { Rule } from "../lib/rules";

interface RuleListProps {
  rules: Rule[];
  categories: Category[];
  onEdit: (rule: Rule) => void;
}

export function RuleList({ rules, categories, onEdit }: RuleListProps) {
  const isMobile = useIsMobile();
  const categoryOf = ({ categoryId }: Rule) => categories.find(({ id }) => id === categoryId);

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      {isMobile ? (
        <ul>
          {rules.map((rule) => {
            const category = categoryOf(rule);
            return (
              <li
                key={rule.id}
                className="relative flex min-h-16 items-center gap-3 border-t px-4 py-3 first:border-t-0"
              >
                <ResultIcon rule={rule} category={category} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <OpenButton rule={rule} onEdit={onEdit} />
                  <span className="truncate text-sm text-muted-foreground">
                    {rule.ignoredReason
                      ? `Não contar, ${ignoredReasons[rule.ignoredReason].toLowerCase()}`
                      : category?.name}
                  </span>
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
              <TableHead className="px-4 text-muted-foreground">
                Quando a descrição contém
              </TableHead>
              <TableHead className="w-8">
                <span className="sr-only">Então</span>
              </TableHead>
              <TableHead className="w-40 px-4 text-muted-foreground">Resultado</TableHead>
              <TableHead className="w-48 px-4 text-muted-foreground">Motivo</TableHead>
              <TableHead className="w-32 px-4 text-right text-muted-foreground">
                Lançamentos
              </TableHead>
              <TableHead className="w-12 px-4">
                <span className="sr-only">Abrir</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rules.map((rule) => {
              const category = categoryOf(rule);
              return (
                <TableRow key={rule.id} className="relative h-13">
                  <TableCell className="px-4">
                    <div className="flex min-w-0">
                      <OpenButton rule={rule} onEdit={onEdit} />
                    </div>
                  </TableCell>
                  <TableCell>
                    <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
                  </TableCell>
                  <TableCell className="px-4">
                    <div className="flex min-w-0 items-center gap-2">
                      <ResultIcon rule={rule} category={category} />
                      {rule.ignoredReason ? (
                        <span className="truncate text-muted-foreground">Não contar</span>
                      ) : (
                        <span className="truncate">{category?.name}</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="truncate px-4 text-muted-foreground">
                    {rule.ignoredReason && ignoredReasons[rule.ignoredReason]}
                  </TableCell>
                  <TableCell className="px-4 text-right text-muted-foreground tabular-nums">
                    {rule.transactionCount}
                  </TableCell>
                  <TableCell className="px-4">
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      <p className="border-t px-4 py-3 text-sm text-muted-foreground">
        {plural(rules.length, "regra", "regras")}
      </p>
    </div>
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
