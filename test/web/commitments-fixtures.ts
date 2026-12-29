import type { Commitment } from "@/features/commitments/lib/commitments";

export function commitment(changes: Partial<Commitment> = {}): Commitment {
  return {
    id: "commitment-1",
    kind: "fixed_bill",
    name: "Aluguel Exemplo",
    amountCents: 210000,
    dueDay: 5,
    startMonth: "2026-01",
    endMonth: null,
    ...changes,
  };
}
