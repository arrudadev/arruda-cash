import { SectionCard } from "@/features/overview/components/section-card";

export function EmptyBlock({
  title,
  description,
  message,
}: {
  title: string;
  description?: string;
  message: string;
}) {
  return (
    <SectionCard title={title} description={description}>
      <p className="border-t p-4 text-muted-foreground">{message}</p>
    </SectionCard>
  );
}
