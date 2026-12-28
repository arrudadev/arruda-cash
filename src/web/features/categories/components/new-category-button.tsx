import { Plus } from "lucide-react";
import { Button } from "@/global/components/ui/button";

interface NewCategoryButtonProps {
  iconOnly?: boolean;
  onClick: () => void;
}

export function NewCategoryButton({ iconOnly, onClick }: NewCategoryButtonProps) {
  return iconOnly ? (
    <Button size="icon" aria-label="Nova categoria" onClick={onClick}>
      <Plus aria-hidden />
    </Button>
  ) : (
    <Button onClick={onClick}>
      <Plus aria-hidden />
      Nova categoria
    </Button>
  );
}
