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

  return (
    <Notice icon={TriangleAlert} {...describePending(uncategorized, review)}>
      <Link
        to={transactionsPath({ month, view: "review" })}
        className={buttonVariants({ variant: "outline" })}
      >
        Revisar
      </Link>
    </Notice>
  );
}
