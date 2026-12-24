import { cn } from "cn";
import { ExternalLink } from "lucide-react";
import { buttonVariants } from "@/global/components/ui/button";

export function PluggyLink({ className }: { className?: string }) {
  return (
    <a
      href="https://meu.pluggy.ai"
      target="_blank"
      rel="noopener noreferrer"
      className={cn(buttonVariants({ variant: "outline" }), className)}
    >
      <ExternalLink aria-hidden />
      Abrir o Meu Pluggy
    </a>
  );
}
