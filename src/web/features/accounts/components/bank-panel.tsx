import { useId, useRef } from "react";
import { SaveError } from "@/global/components/save-error";
import { SidePanel } from "@/global/components/side-panel";
import { SwitchField } from "@/global/components/switch-field";
import { Button } from "@/global/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/global/components/ui/field";
import { Input } from "@/global/components/ui/input";
import { Separator } from "@/global/components/ui/separator";
import { Spinner } from "@/global/components/ui/spinner";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { useSaveBank } from "../hooks/use-save-bank";
import type { Bank } from "../lib/accounts";
import { codeMessage } from "../lib/error-message";

interface BankPanelProps {
  /** `undefined` to add one. Kept while the panel closes, so that it does not change on the way out. */
  bank: Bank | undefined;
  open: boolean;
  onClose: () => void;
}

export function BankPanel({ bank, open, onClose }: BankPanelProps) {
  const isMobile = useIsMobile();
  const save = useSaveBank();
  const nameRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const itemIdId = useId();
  const hintId = useId();

  function close() {
    save.reset();
    onClose();
  }

  function submit(fields: FormData) {
    if (save.isPending) {
      return;
    }
    save.mutate(
      {
        name: String(fields.get("name")),
        itemId: String(fields.get("itemId")),
        ...(bank && { id: bank.id, active: fields.has("active") }),
      },
      { onSuccess: close },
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
      title={bank ? bank.name : "Adicionar banco"}
      {...(!isMobile && { initialFocus: nameRef })}
      onSubmit={submit}
      footer={
        <>
          <Button variant="outline" disabled={save.isPending} onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending && <Spinner aria-hidden />}
            {bank ? "Salvar" : "Adicionar"}
          </Button>
        </>
      }
    >
      {save.error && <SaveError message={codeMessage(save.error)} />}
      <div key={bank?.id} className="flex flex-col gap-6">
        <Field>
          <FieldLabel htmlFor={nameId}>Nome do banco</FieldLabel>
          <Input
            ref={nameRef}
            id={nameId}
            name="name"
            defaultValue={bank?.name}
            required
            maxLength={60}
            autoComplete="off"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={itemIdId}>ID da conexão</FieldLabel>
          <Input
            id={itemIdId}
            name="itemId"
            defaultValue={bank?.itemId}
            required
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-describedby={hintId}
          />
          <FieldDescription id={hintId}>
            {bank
              ? "Troque só se o ID deste banco mudou. Para outro banco, adicione um novo."
              : "Copie no Meu Pluggy, em Acesso à API."}
          </FieldDescription>
        </Field>
        {bank && (
          <>
            <Separator />
            <SwitchField
              name="active"
              label="Banco ativo"
              description="Ao desativar, as contas e o que já entrou continuam."
              defaultChecked={bank.active}
            />
          </>
        )}
      </div>
    </SidePanel>
  );
}
