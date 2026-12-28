import { Tags } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { NewRuleButton } from "@/features/rules/components/new-rule-button";
import { RuleList } from "@/features/rules/components/rule-list";
import { type OpenedRule, RulePanel } from "@/features/rules/components/rule-panel";
import { useRules } from "@/features/rules/hooks/use-rules";
import type { Rule } from "@/features/rules/lib/rules";
import { EmptyPage } from "@/global/components/empty-page";
import { LoadError } from "@/global/components/load-error";
import { Page } from "@/global/components/page";
import { Badge } from "@/global/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/global/components/ui/tabs";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { CategoriesSkeleton } from "../components/categories-skeleton";
import { CategoryList } from "../components/category-list";
import { CategoryPanel } from "../components/category-panel";
import { NewCategoryButton } from "../components/new-category-button";
import { useCategories } from "../hooks/use-categories";
import type { Category } from "../lib/categories";

type Tab = "categories" | "rules";

export function CategoriesPage() {
  const isMobile = useIsMobile();
  const categories = useCategories();
  const rules = useRules();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "rules" ? "rules" : "categories";
  // A panel keeps what it was opened with, so its fields do not change while the list is loaded again.
  const [panel, setPanel] = useState<{ category?: Category; open: boolean }>();
  const [rulePanel, setRulePanel] = useState<{ opened: OpenedRule; open: boolean }>();
  const addCategory = () => setPanel({ open: true });
  const openRule = (rule?: Rule) => setRulePanel({ opened: { rule }, open: true });

  function categoriesContent() {
    if (!categories.data) {
      return categories.isError ? (
        <LoadError onRetry={() => categories.refetch()} retrying={categories.isFetching} />
      ) : (
        <CategoriesSkeleton />
      );
    }
    if (!categories.data.length) {
      return (
        <EmptyPage
          icon={Tags}
          title="Nenhuma categoria ainda"
          description="Crie categorias para organizar seus gastos do seu jeito."
        >
          <NewCategoryButton onClick={addCategory} />
        </EmptyPage>
      );
    }
    return (
      <CategoryList
        categories={categories.data}
        onEdit={(category) => setPanel({ category, open: true })}
      />
    );
  }

  function rulesContent() {
    const queries = [rules, categories];
    if (!rules.data || !categories.data) {
      return queries.some((query) => !query.data && query.isError) ? (
        <LoadError
          onRetry={() => {
            for (const query of queries) {
              void query.refetch();
            }
          }}
          retrying={queries.some((query) => query.isFetching)}
        />
      ) : (
        <CategoriesSkeleton />
      );
    }
    if (!rules.data.length) {
      return (
        <EmptyPage
          icon={Tags}
          title="Nenhuma regra ainda"
          description="Uma regra categoriza sozinha o que se repete. Você também pode criar uma ao corrigir um lançamento."
        />
      );
    }
    return <RuleList rules={rules.data} categories={categories.data} onEdit={openRule} />;
  }

  function action() {
    if (tab === "rules") {
      return (
        rules.data &&
        categories.data && <NewRuleButton iconOnly={isMobile} onClick={() => openRule()} />
      );
    }
    return (
      !!categories.data?.length && <NewCategoryButton iconOnly={isMobile} onClick={addCategory} />
    );
  }

  return (
    <Page title="Categorias e regras" backTo="/more" actions={action()}>
      <Tabs
        value={tab}
        onValueChange={(value: Tab) => setParams(value === "rules" ? { tab: value } : {})}
        className="flex-1 gap-4 md:gap-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList className="max-md:w-full">
            <PageTab value="categories" label="Categorias" count={categories.data?.length} />
            <PageTab value="rules" label="Regras" count={rules.data?.length} />
          </TabsList>
          {tab === "rules" && !isMobile && !!rules.data?.length && (
            <p className="text-sm text-muted-foreground">
              Se duas regras servirem, vale a de texto mais longo.
            </p>
          )}
        </div>
        <TabsContent value="categories" className="flex flex-col">
          {categoriesContent()}
        </TabsContent>
        <TabsContent value="rules" className="flex flex-col">
          {rulesContent()}
        </TabsContent>
      </Tabs>
      {/* Outside of the lists, so that adding the first one does not remount its panel. */}
      <CategoryPanel
        category={panel?.category}
        open={!!panel?.open}
        onClose={() => setPanel((current) => current && { ...current, open: false })}
      />
      <RulePanel
        opened={rulePanel?.opened}
        categories={categories.data ?? []}
        open={!!rulePanel?.open}
        onClose={() => setRulePanel((current) => current && { ...current, open: false })}
      />
    </Page>
  );
}

function PageTab({
  value,
  label,
  count,
}: {
  value: Tab;
  label: string;
  count?: number | undefined;
}) {
  return (
    <TabsTrigger value={value}>
      {label} {count !== undefined && <Badge variant="secondary">{count}</Badge>}
    </TabsTrigger>
  );
}
