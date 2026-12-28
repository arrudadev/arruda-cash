import { useId } from "react";
import { Field, FieldLabel } from "@/global/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/global/components/ui/select";
import type { Category } from "../lib/categories";
import { ColorDot } from "./color-dot";

const none = "none";
const noneLabel = "Sem categoria";

interface DestinationFieldProps {
  categories: Category[];
  /** An ID, or `none`. */
  destination: string | null;
  onChange: (destination: string | null) => void;
}

export function DestinationField({ categories, destination, onChange }: DestinationFieldProps) {
  const id = useId();
  const selected = categories.find((category) => category.id === destination);

  return (
    <Field>
      <FieldLabel htmlFor={id}>Mover para</FieldLabel>
      <Select value={destination} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue>
            {selected ? (
              <>
                <ColorDot color={selected.color} />
                <span className="truncate">{selected.name}</span>
              </>
            ) : destination === none ? (
              noneLabel
            ) : (
              <span className="text-muted-foreground">Escolha uma categoria</span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectItem value={none}>{noneLabel}</SelectItem>
          {categories.map((category) => (
            <SelectItem key={category.id} value={category.id}>
              <ColorDot color={category.color} />
              {category.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
