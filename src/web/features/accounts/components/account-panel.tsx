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
import { useSaveAccount } from "../hooks/use-save-account";
import { type Account, type Bank, nameOf, typeLabels } from "../lib/accounts";
import { codeMessage } from "../lib/error-message";

interface AccountPanelProps {
  /** Kept while the panel closes, so that it does not empty on the way out. */
  selected: { bank: Bank; account: Account } | undefined;
  open: boolean;
  onClose: () => void;
}

export function AccountPanel({ selected, open, onClose }: AccountPanelProps) {
  const isMobile = useIsMobile();
  const save = useSaveAccount();
  const nameRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const hintId = useId();
  const { bank, account } = selected ?? {};
  const unavailable = account?.isMissing || !bank?.active;

  function close() {
    save.reset();
    onClose();
  }

  function submit(fields: FormData) {
    if (!account || save.isPending) {
      return;
    }
    save.mutate(
      {
        id: account.id,
        displayName: String(fields.get("displayName")),
        // A disabled switch sends nothing, which would read as turned off.
        ...(!unavailable && { syncEnabled: fields.has("syncEnabled") }),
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
      title={account ? nameOf(account) : ""}
      {...(account && {
        description: [
          bank?.name,
          typeLabels[account.type].toLowerCase(),
          account.lastDigits && `final ${account.lastDigits}`,
        ]
          .filter(Boolean)
          .join(", "),
      })}
      {...(!isMobile && { initialFocus: nameRef })}
      onSubmit={submit}
      footer={
        <>
          <Button variant="outline" disabled={save.isPending} onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending && <Spinner aria-hidden />}
            Salvar
          </Button>
        </>
      }
    >
      {save.error && <SaveError message={codeMessage(save.error)} />}
      {account && (
        <div key={account.id} className="flex flex-col gap-6">
          <Field>
            <FieldLabel htmlFor={nameId}>Nome no app</FieldLabel>
            <Input
              ref={nameRef}
              id={nameId}
              name="displayName"
              defaultValue={account.displayName ?? ""}
              placeholder={account.originalName}
              maxLength={60}
              autoComplete="off"
              aria-describedby={hintId}
            />
            <FieldDescription id={hintId}>
              Sem nome, volta a ser {account.originalName}.
            </FieldDescription>
          </Field>
          <Separator />
          <SwitchField
            name="syncEnabled"
            label="Sincronizar lançamentos"
            description="Ao desligar, o que já entrou continua."
            defaultChecked={account.syncEnabled}
            disabled={unavailable}
          />
        </div>
      )}
    </SidePanel>
  );
}
