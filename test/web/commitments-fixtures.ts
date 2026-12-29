import type { Commitment, Installment } from "@/features/commitments/lib/commitments";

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

export function installment(changes: Partial<Installment> = {}): Installment {
  return {
    id: "installment-1",
    description: "Loja Exemplo",
    date: "2026-01-14",
    amountCents: 8990,
    number: 3,
    total: 10,
    ...changes,
  };
}
