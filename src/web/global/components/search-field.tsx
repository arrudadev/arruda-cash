import { cn } from "cn";
import { Search } from "lucide-react";
import type { ComponentProps } from "react";
import { Input } from "@/global/components/ui/input";

interface SearchFieldProps
  extends Pick<ComponentProps<typeof Input>, "aria-label" | "maxLength" | "className"> {
  value: string;
  onChange: (value: string) => void;
}

/** `className` sizes the field. */
export function SearchField({ value, onChange, className, ...input }: SearchFieldProps) {
  return (
    <div className={cn("relative", className)}>
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Buscar"
        autoComplete="off"
        className="pl-9"
        {...input}
      />
    </div>
  );
}
