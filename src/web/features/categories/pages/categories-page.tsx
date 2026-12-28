import { Tags } from "lucide-react";
import { useState } from "react";
import { EmptyPage } from "@/global/components/empty-page";
import { LoadError } from "@/global/components/load-error";
import { Page } from "@/global/components/page";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { CategoriesSkeleton } from "../components/categories-skeleton";
import { CategoryList } from "../components/category-list";
import { CategoryPanel } from "../components/category-panel";
import { NewCategoryButton } from "../components/new-category-button";
import { useCategories } from "../hooks/use-categories";
import type { Category } from "../lib/categories";

export function CategoriesPage() {
  const isMobile = useIsMobile();
  const categories = useCategories();
  // A panel keeps what it was opened with, so its fields do not change while the list is loaded again.
  const [panel, setPanel] = useState<{ category?: Category; open: boolean }>();
  const addCategory = () => setPanel({ open: true });

  function content() {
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

  return (
    <Page
      title="Categorias e regras"
      backTo="/more"
      actions={
        !!categories.data?.length && <NewCategoryButton iconOnly={isMobile} onClick={addCategory} />
      }
    >
      {content()}
      {/* Outside of the list, so that adding the first category does not remount it. */}
      <CategoryPanel
        category={panel?.category}
        open={!!panel?.open}
        onClose={() => setPanel((current) => current && { ...current, open: false })}
      />
    </Page>
  );
}
