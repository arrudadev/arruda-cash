import { useState } from "react";
import { toast } from "sonner";
import { MonthField } from "@/global/components/month-field";
import { SaveError } from "@/global/components/save-error";
import { SidePanel } from "@/global/components/side-panel";
import { Button } from "@/global/components/ui/button";
import { Spinner } from "@/global/components/ui/spinner";
import { addMonths, currentMonth } from "@/global/lib/dates";
import { plural } from "@/global/lib/plural";
import { useImportStartPreview, useSaveImportStart } from "../hooks/use-import-start";
import { DeleteBeforeDialog } from "./delete-before-dialog";

// As far back as the first synchronization of an account goes, so that opening the panel proposes to delete nothing.
const monthsOfFirstRead = 12;

interface ImportStartPanelProps {
  saved: string | null;
  open: boolean;
  onClose: () => void;
}

export function ImportStartPanel({ saved, open, onClose }: ImportStartPanelProps) {
  const save = useSaveImportStart();
  const [chosen, setChosen] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const month = chosen ?? saved ?? addMonths(currentMonth(), -monthsOfFirstRead);
  const isFuture = month > currentMonth();
  const preview = useImportStartPreview(month, open && !isFuture);
  const removed = preview.isFetching ? undefined : preview.data?.removed;

  function close() {
    save.reset();
    setChosen(undefined);
    setConfirming(false);
    onClose();
  }

  function saveMonth() {
    save.mutate(month, {
      onSuccess: (result) => {
        toast.success(
          result.removed
            ? plural(result.removed, "lançamento apagado", "lançamentos apagados")
            : "Mês inicial salvo",
        );
        close();
      },
    });
  }

  function submit() {
    if (removed === undefined || isFuture || save.isPending) {
      return;
    }
    if (removed) {
      save.reset();
      setConfirming(true);
      return;
    }
    saveMonth();
  }

  const effect = () => {
    if (isFuture) {
      return "Escolha um mês que já começou.";
    }
    if (preview.isFetching) {
      return "Contando lançamentos…";
    }
    if (removed === undefined) {
      return "Não foi possível contar o que seria apagado.";
    }
    return removed
      ? `${plural(removed, "lançamento será apagado", "lançamentos serão apagados")}.`
      : "Nenhum lançamento será apagado.";
  };

  return (
    <SidePanel
      open={open}
      onOpenChange={(next) => {
        if (!next && !save.isPending) {
          close();
        }
      }}
      title="Importar a partir de"
      description="O que é de antes deste mês sai do app e não volta ao sincronizar."
      onSubmit={submit}
      footer={
        <>
          <Button variant="outline" disabled={save.isPending} onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || removed === undefined || isFuture}>
            {save.isPending && <Spinner aria-hidden />}
            Salvar
          </Button>
        </>
      }
    >
      {save.error && !confirming && <SaveError message={undefined} />}
      <MonthField label="Mês inicial" month={month} onChange={setChosen} />
      <div className="flex flex-col items-start gap-3 text-sm">
        <p aria-live="polite" className="font-medium">
          {effect()}
        </p>
        {preview.isError && !preview.isFetching && !isFuture && (
          <Button variant="outline" onClick={() => preview.refetch()}>
            Tentar de novo
          </Button>
        )}
        <p className="text-muted-foreground">
          Um lançamento que você mudou de mês em “Conta em” continua, se a data dele ou o mês em que
          conta for deste em diante. Escolher depois um mês anterior não traz de volta o que foi
          apagado.
        </p>
      </div>
      <DeleteBeforeDialog
        month={month}
        count={removed ?? 0}
        open={confirming}
        pending={save.isPending}
        failed={save.isError}
        onCancel={() => {
          save.reset();
          setConfirming(false);
        }}
        onConfirm={saveMonth}
      />
    </SidePanel>
  );
}
