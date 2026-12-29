import { Plus } from "lucide-react";
import { Button } from "@/global/components/ui/button";

interface NewCommitmentButtonProps {
  iconOnly?: boolean;
  onClick: () => void;
}

export function NewCommitmentButton({ iconOnly, onClick }: NewCommitmentButtonProps) {
  return iconOnly ? (
    <Button size="icon" aria-label="Novo compromisso" onClick={onClick}>
      <Plus aria-hidden />
    </Button>
  ) : (
    <Button onClick={onClick}>
      <Plus aria-hidden />
      Novo compromisso
    </Button>
  );
}
