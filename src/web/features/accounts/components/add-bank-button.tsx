import { Plus } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "@/global/components/ui/button";

export function AddBankButton(props: ComponentProps<typeof Button>) {
  return (
    <Button variant="outline" {...props}>
      <Plus aria-hidden />
      Adicionar banco
    </Button>
  );
}
