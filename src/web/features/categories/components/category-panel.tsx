import { useId, useRef } from "react";
import { SaveError } from "@/global/components/save-error";
import { SidePanel } from "@/global/components/side-panel";
import { Button } from "@/global/components/ui/button";
import { Field, FieldLabel } from "@/global/components/ui/field";
import { Input } from "@/global/components/ui/input";
import { Spinner } from "@/global/components/ui/spinner";
import { useIsMobile } from "@/global/hooks/use-is-mobile";
import { useSaveCategory } from "../hooks/use-save-category";
import type { Category, CategoryColor } from "../lib/categories";
import { categoryErrorMessage } from "../lib/error-message";
import { ColorField } from "./color-field";

interface CategoryPanelProps {
  /** `undefined` to add one. Kept while the panel closes, so that it does not change on the way out. */
  category: Category | undefined;
  open: boolean;
  onClose: () => void;
}

export function CategoryPanel({ category, open, onClose }: CategoryPanelProps) {
  const isMobile = useIsMobile();
  const save = useSaveCategory();
  const nameRef = useRef<HTMLInputElement>(null);
  const nameId = useId();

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
        color: fields.get("color") as CategoryColor,
        ...(category && { id: category.id }),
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
        <ColorField defaultValue={category?.color ?? "blue"} />
      </div>
    </SidePanel>
  );
}
