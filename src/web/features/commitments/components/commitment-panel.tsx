import { useRef, useState } from "react";
import { toast } from "sonner";
import { SaveError } from "@/global/components/save-error";
import { SidePanel } from "@/global/components/side-panel";
import { Button } from "@/global/components/ui/button";
import { FieldError } from "@/global/components/ui/field";
import { Separator } from "@/global/components/ui/separator";
import { Spinner } from "@/global/components/ui/spinner";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { formatMonth } from "@/global/lib/dates";
import { useSaveCommitment } from "../hooks/use-save-commitment";
import { parseAmount, toAmountText } from "../lib/amount";
import {
  type Commitment,
  type CommitmentData,
  type CommitmentKind,
  commitmentKinds,
  describeAbsence,
  describeEnd,
  kinds,
  maxNameLength,
} from "../lib/commitments";
import { commitmentErrorMessage } from "../lib/error-message";
import { ChoiceField } from "./choice-field";
import { DeleteCommitmentDialog } from "./delete-commitment-dialog";
import { MonthField } from "./month-field";
import { TextField } from "./text-field";

export interface OpenedCommitment {
  /** `undefined` to add one. */
  commitment?: Commitment;
  /** The one that a new one starts with. */
  kind: CommitmentKind;
}

interface Draft {
  kind: CommitmentKind;
  name: string;
  amount: string;
  dueDay: string;
  startMonth: string;
  ends: boolean;
  /** Until one is chosen, it follows the open month and the start. */
  endMonth: string | undefined;
}

interface CommitmentPanelProps {
  /** A new object each time one is opened, so that the fields start from what is saved. Kept while it closes. */
  opened: OpenedCommitment | undefined;
  /** The one of the page. */
  month: string;
  open: boolean;
  onClose: () => void;
}

export function CommitmentPanel({ opened, month, open, onClose }: CommitmentPanelProps) {
  const isMobile = useIsMobile();
  const save = useSaveCommitment();
  const nameRef = useRef<HTMLInputElement>(null);
  const [edited, setEdited] = useState<{ of: OpenedCommitment; draft: Draft }>();
  // What is missing is only told after trying to save.
  const [tried, setTried] = useState<OpenedCommitment>();
  const [deleting, setDeleting] = useState(false);
  const commitment = opened?.commitment;
  const draft = edited && edited.of === opened ? edited.draft : initialDraft(opened, month);
  const endMonth = draft.endMonth ?? (month > draft.startMonth ? month : draft.startMonth);
  const name = draft.name.trim();
  const amountCents = parseAmount(draft.amount);
  const dueDay = parseDueDay(draft.dueDay);
  const endsBeforeStart = draft.ends && endMonth < draft.startMonth;
  const show = !!opened && tried === opened;

  function change(changes: Partial<Draft>) {
    if (opened) {
      setEdited({ of: opened, draft: { ...draft, ...changes } });
    }
  }

  function close() {
    save.reset();
    setDeleting(false);
    setTried(undefined);
    onClose();
  }

  function submit() {
    if (!opened || save.isPending) {
      return;
    }
    if (!name || !amountCents || dueDay === undefined || endsBeforeStart) {
      setTried(opened);
      return;
    }
    const data: CommitmentData = {
      kind: draft.kind,
      name,
      amountCents,
      dueDay,
      startMonth: draft.startMonth,
      endMonth: draft.ends ? endMonth : null,
    };
    save.mutate(
      { id: commitment?.id, ...data },
      {
        onSuccess: () => {
          const absence = describeAbsence(data, month);
          if (absence) {
            toast.success(absence);
          }
          close();
        },
      },
    );
  }

  return (
    <SidePanel
      open={open}
      onOpenChange={(next) => {
        if (!next && !save.isPending) {
          close();
        }
      }}
      title={commitment?.name ?? "Novo compromisso"}
      description={
        commitment
          ? `${kinds[commitment.kind].name}, ${describeEnd(commitment.endMonth).toLowerCase()}`
          : "Vale em todos os meses, do início ao fim."
      }
      {...(!isMobile && !commitment && { initialFocus: nameRef })}
      onSubmit={submit}
      footer={
        <>
          <Button variant="outline" disabled={save.isPending} onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending && <Spinner aria-hidden />}
            {commitment ? "Salvar" : "Criar compromisso"}
          </Button>
        </>
      }
    >
      {save.error && <SaveError message={commitmentErrorMessage(save.error)} />}
      <ChoiceField
        label="Tipo"
        value={draft.kind}
        options={commitmentKinds.map((kind) => ({ value: kind, label: kinds[kind].name }))}
        onChange={(kind) => change({ kind })}
      />
      <TextField
        ref={nameRef}
        label="Nome"
        value={draft.name}
        onChange={(event) => change({ name: event.target.value })}
        maxLength={maxNameLength}
        error={show && !name ? "Digite um nome." : undefined}
      />
      <div className="grid grid-cols-2 items-start gap-3">
        <TextField
          label="Valor estimado por mês"
          unit="R$"
          inputMode="decimal"
          value={draft.amount}
          onChange={(event) => change({ amount: event.target.value })}
          error={show && !amountCents ? "Use um valor maior que zero, como 1.234,56." : undefined}
        />
        <TextField
          label="Dia do vencimento"
          placeholder="Opcional"
          inputMode="numeric"
          value={draft.dueDay}
          onChange={(event) => change({ dueDay: event.target.value })}
          error={show && dueDay === undefined ? "Use um dia de 1 a 31." : undefined}
        />
      </div>
      <ChoiceField
        label="Termina"
        value={draft.ends ? "month" : "never"}
        options={[
          { value: "never", label: "Sem fim" },
          { value: "month", label: "Em um mês" },
        ]}
        onChange={(value) => change({ ends: value === "month" })}
      />
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-3">
          <MonthField
            label="Começa em"
            month={draft.startMonth}
            onChange={(startMonth) => change({ startMonth })}
          />
          {draft.ends && (
            <MonthField
              label="Último mês"
              month={endMonth}
              onChange={(value) => change({ endMonth: value })}
            />
          )}
        </div>
        {endsBeforeStart && (
          <FieldError>
            O último mês não pode ser antes de {formatMonth(draft.startMonth)}.
          </FieldError>
        )}
      </div>
      {commitment && (
        <>
          <Separator />
          <Button
            variant="destructive"
            className="md:self-start"
            disabled={save.isPending}
            onClick={() => {
              save.reset();
              setDeleting(true);
            }}
          >
            Excluir
          </Button>
          <DeleteCommitmentDialog
            commitment={commitment}
            open={deleting}
            onOpenChange={setDeleting}
            onDeleted={close}
          />
        </>
      )}
    </SidePanel>
  );
}

function initialDraft(opened: OpenedCommitment | undefined, month: string): Draft {
  const commitment = opened?.commitment;
  return {
    kind: commitment?.kind ?? opened?.kind ?? "fixed_bill",
    name: commitment?.name ?? "",
    amount: commitment ? toAmountText(commitment.amountCents) : "",
    dueDay: commitment?.dueDay ? String(commitment.dueDay) : "",
    startMonth: commitment?.startMonth ?? month,
    ends: !!commitment?.endMonth,
    endMonth: commitment?.endMonth ?? undefined,
  };
}

/** `null` when it is left empty, and `undefined` when it is not a day. */
function parseDueDay(text: string) {
  const typed = text.trim();
  if (!typed) {
    return null;
  }
  const day = Number(typed);
  return /^\d{1,2}$/.test(typed) && day >= 1 && day <= 31 ? day : undefined;
}
