import type { ComponentProps } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/global/components/ui/select";
import { isReviewReason, type ReviewReason, reviewReasons } from "../lib/transactions";

const all = "all";
const allLabel = "Tudo a revisar";

interface ReviewReasonSelectProps
  extends Pick<ComponentProps<typeof SelectTrigger>, "id" | "className" | "aria-label"> {
  reason: ReviewReason | undefined;
  onChange: (reason: ReviewReason | undefined) => void;
}

export function ReviewReasonSelect({ reason, onChange, ...trigger }: ReviewReasonSelectProps) {
  return (
    <Select
      value={reason ?? all}
      onValueChange={(value) => onChange(isReviewReason(value) ? value : undefined)}
    >
      <SelectTrigger {...trigger}>
        <SelectValue>{reason ? reviewReasons[reason] : allLabel}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectItem value={all}>{allLabel}</SelectItem>
        {Object.entries(reviewReasons).map(([value, label]) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
