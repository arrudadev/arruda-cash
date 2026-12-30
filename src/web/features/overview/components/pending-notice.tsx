import { TriangleAlert } from "lucide-react";
import { Link } from "react-router";
import { Notice } from "@/global/components/notice";
import { buttonVariants } from "@/global/components/ui/button";
import { describePending, transactionsPath } from "../lib/overview";

interface PendingNoticeProps {
  month: string;
  uncategorized: number;
  review: number;
}

export function PendingNotice({ month, uncategorized, review }: PendingNoticeProps) {
  if (!uncategorized && !review) {
    return null;
  }
  const action = buttonVariants({ variant: "outline" });

  return (
    <Notice icon={TriangleAlert} title={describePending(uncategorized, review)}>
      <div className="flex gap-3 max-md:*:flex-1">
        {uncategorized > 0 && (
          <Link to={transactionsPath({ month, category: "none" })} className={action}>
            Categorizar
          </Link>
        )}
        {review > 0 && (
          <Link to={transactionsPath({ month, view: "review" })} className={action}>
            Revisar
          </Link>
        )}
      </div>
    </Notice>
  );
}
