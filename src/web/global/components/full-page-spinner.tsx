import { Spinner } from "@/global/components/ui/spinner";

export function FullPageSpinner() {
  return (
    <div className="flex min-h-svh items-center justify-center">
      <Spinner aria-label="Carregando" className="size-6" />
    </div>
  );
}
