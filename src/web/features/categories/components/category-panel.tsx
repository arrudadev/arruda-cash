import { useId, useRef, useState } from "react";
import { SaveError } from "@/global/components/save-error";
import { SidePanel } from "@/global/components/side-panel";
import { SwitchField } from "@/global/components/switch-field";
import { Button } from "@/global/components/ui/button";
import { Field, FieldLabel } from "@/global/components/ui/field";
import { Input } from "@/global/components/ui/input";
import { Separator } from "@/global/components/ui/separator";
import { Spinner } from "@/global/components/ui/spinner";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { useSaveCategory } from "../hooks/use-save-category";
import type { Category, CategoryColor } from "../lib/categories";
import { categoryErrorMessage } from "../lib/error-message";
import { ColorField } from "./color-field";
import { DeleteCategoryDialog } from "./delete-category-dialog";

interface CategoryPanelProps {
  /** `undefined` to add one. Kept while the panel closes, so that it does not change on the way out. */
  category: Category | undefined;
  open: boolean;
  onClose: () => void;
  onCreated?: (id: string) => void;
}

export function CategoryPanel({ category, open, onClose, onCreated }: CategoryPanelProps) {
  const isMobile = useIsMobile();
  const save = useSaveCategory();
  const nameRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const [deleting, setDeleting] = useState(false);

  function close() {
    save.reset();
    setDeleting(false);
    onClose();
  }

  function submit(fields: FormData) {
    if (save.isPending) {
      return;
    }
    save.mutate(
      {
        name: String(fields.get("name")),
        color: fields.get("color") as CategoryColor,
        commitment: fields.has("commitment"),
        ...(category && { id: category.id }),
      },
      {
        onSuccess: (created) => {
          if (created) {
            onCreated?.(created.id);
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
      title={category ? category.name : "Nova categoria"}
      {...(!isMobile && { initialFocus: nameRef })}
      onSubmit={submit}
      footer={
        <>
          <Button variant="outline" disabled={save.isPending} onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending && <Spinner aria-hidden />}
            {category ? "Salvar" : "Criar categoria"}
          </Button>
        </>
      }
    >
      {save.error && <SaveError message={categoryErrorMessage(save.error)} />}
      <div key={category?.id} className="flex flex-col gap-6">
        <Field>
          <FieldLabel htmlFor={nameId}>Nome</FieldLabel>
          <Input
            ref={nameRef}
            id={nameId}
            name="name"
            defaultValue={category?.name}
            required
            maxLength={60}
            autoComplete="off"
          />
        </Field>
        <ColorField current={category?.color} />
        <SwitchField
          name="commitment"
          label="É compromisso"
          description="O que está nela conta nos gastos fixos, e não nos variáveis, em todos os meses."
          defaultChecked={category?.commitment ?? false}
        />
        {category && (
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
          </>
        )}
      </div>
      {category && (
        <DeleteCategoryDialog
          category={category}
          open={deleting}
          onOpenChange={setDeleting}
          onDeleted={close}
        />
      )}
    </SidePanel>
  );
}
