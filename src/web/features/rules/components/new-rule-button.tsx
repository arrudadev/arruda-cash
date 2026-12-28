import { Plus } from "lucide-react";
import { Button } from "@/global/components/ui/button";

interface NewRuleButtonProps {
  iconOnly?: boolean;
  onClick: () => void;
}

export function NewRuleButton({ iconOnly, onClick }: NewRuleButtonProps) {
  return iconOnly ? (
    <Button size="icon" aria-label="Nova regra" onClick={onClick}>
      <Plus aria-hidden />
    </Button>
  ) : (
    <Button onClick={onClick}>
      <Plus aria-hidden />
      Nova regra
    </Button>
  );
}
