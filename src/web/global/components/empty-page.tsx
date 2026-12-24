import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/global/components/ui/empty";

interface EmptyPageProps {
  icon: LucideIcon;
  title: string;
  /** `h1` when there is no page title above it. */
  heading?: "h1" | "h2";
  description: string;
  children?: ReactNode;
}

export function EmptyPage({
  icon: Icon,
  title,
  heading: Heading = "h2",
  description,
  children,
}: EmptyPageProps) {
  return (
    <Empty className="gap-6 border text-wrap md:p-12">
      <EmptyHeader className="w-full max-w-100">
        <EmptyMedia variant="icon" className="mb-4 size-12 [&_svg:not([class*='size-'])]:size-5">
          <Icon aria-hidden />
        </EmptyMedia>
        <EmptyTitle className="text-base leading-6 tracking-normal">
          <Heading>{title}</Heading>
        </EmptyTitle>
        <EmptyDescription className="leading-5">{description}</EmptyDescription>
      </EmptyHeader>
      {children && <EmptyContent className="max-w-100 max-md:*:w-full">{children}</EmptyContent>}
    </Empty>
  );
}
