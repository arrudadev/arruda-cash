import { cn } from "cn";
import { ChevronDown, ChevronRight, RotateCw } from "lucide-react";
import { useId, useState } from "react";
import type { Category } from "@/features/categories/lib/categories";
import { ignoredReasons } from "@/features/transactions/lib/transactions";
import { Badge } from "@/global/components/ui/badge";
import { Button } from "@/global/components/ui/button";
import { Separator } from "@/global/components/ui/separator";
import { Spinner } from "@/global/components/ui/spinner";
import type { Rule, RuleResult } from "../lib/rules";
import { OpenRuleButton, ResultIcon, resultOf } from "./rule-result";

interface TransactionRulesProps {
  rules: Rule[] | undefined;
  matchingIds: string[] | undefined;
  result: RuleResult | undefined;
  categories: Category[];
  failed: boolean;
  retrying: boolean;
  onRetry: () => void;
  onOpen: (rule: Rule) => void;
}

export function TransactionRules({
  rules,
  matchingIds,
  result,
  categories,
  failed,
  retrying,
  onRetry,
  onOpen,
}: TransactionRulesProps) {
  const [expanded, setExpanded] = useState(false);
  const [listed, setListed] = useState(false);
  const matchingTitleId = useId();
  const othersId = useId();

  if (!rules || !matchingIds) {
    return (
      <>
        <Separator />
        {failed ? (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="text-sm text-muted-foreground">
              Não foi possível carregar as regras.
            </p>
            <Button variant="outline" size="sm" disabled={retrying} onClick={onRetry}>
              <RotateCw aria-hidden />
              Tentar de novo
            </Button>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner aria-hidden />
            Carregando as regras…
          </p>
        )}
      </>
    );
  }

  const matching = matchingIds.flatMap((id) => rules.find((rule) => rule.id === id) ?? []);
  const others = result
    ? rules.filter((rule) => !matchingIds.includes(rule.id) && gives(rule, result))
    : [];
  if (!matching.length && !others.length) {
    // After the last one is deleted, the focus needs something to go to.
    return listed ? (
      <>
        <Separator />
        <p className="text-sm text-muted-foreground">Nenhuma regra para este lançamento.</p>
      </>
    ) : null;
  }
  if (!listed) {
    setListed(true);
  }

  // The list of the rules may not have the one that wins yet, and then nothing is said about winning.
  const contested = matching.length > 1 && matching[0]?.id === matchingIds[0];

  // The other rules all have the result that the button above them says.
  const rowOf = (rule: Rule, { described = false, wins = false } = {}) => {
    const category = categories.find(({ id }) => id === rule.categoryId);
    return (
      <li
        key={rule.id}
        className={cn(
          "relative flex items-center gap-3 border-t px-4 py-2 first:border-t-0",
          described ? "min-h-14" : "min-h-11",
        )}
      >
        <ResultIcon rule={rule} category={category} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <OpenRuleButton rule={rule} onOpen={onOpen} />
          {described && (
            <span className="truncate text-sm text-muted-foreground">
              {resultOf(rule, category)}
            </span>
          )}
        </div>
        {wins && <Badge variant="secondary">Prevalece</Badge>}
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </li>
    );
  };

  return (
    <>
      <Separator />
      {matching.length > 0 && (
        <section aria-labelledby={matchingTitleId} className="flex flex-col gap-2">
          <h3 id={matchingTitleId} className="text-sm font-medium">
            Regras que encontram este lançamento
          </h3>
          {contested && (
            <p className="text-sm text-muted-foreground">
              Quando mais de uma serve, vale a de texto mais longo.
            </p>
          )}
          <ul className="overflow-hidden rounded-xl border bg-card">
            {matching.map((rule, index) =>
              rowOf(rule, { described: true, wins: contested && index === 0 }),
            )}
          </ul>
        </section>
      )}
      {result && others.length > 0 && (
        <div className="flex flex-col gap-2">
          <Button
            variant="outline"
            className="justify-between"
            aria-expanded={expanded}
            {...(expanded && { "aria-controls": othersId })}
            onClick={() => setExpanded(!expanded)}
          >
            <span className="truncate">
              {titleOf(result, categories, matching.length > 0)} ({others.length})
            </span>
            <ChevronDown
              aria-hidden
              className={cn("transition-transform", expanded && "rotate-180")}
            />
          </Button>
          {expanded && (
            // The buttons of the rows would otherwise be squeezed to fit in the panel.
            <ul id={othersId} className="shrink-0 overflow-hidden rounded-xl border bg-card">
              {others.map((rule) => rowOf(rule))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}

function gives({ categoryId, ignoredReason }: Rule, result: RuleResult) {
  return "categoryId" in result
    ? categoryId === result.categoryId
    : ignoredReason === result.ignoredReason;
}

function titleOf(result: RuleResult, categories: Category[], afterMatching: boolean) {
  const rules = afterMatching ? "Outras regras" : "Regras";
  if ("ignoredReason" in result) {
    return `${rules} com o motivo ${ignoredReasons[result.ignoredReason]}`;
  }
  const category = categories.find(({ id }) => id === result.categoryId);
  return `${rules} de ${category?.name ?? "outra categoria"}`;
}
