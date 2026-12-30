import type { Commitment, Installment } from "@/features/commitments/lib/commitments";
import type { Transaction } from "@/features/transactions/lib/transactions";
import { transaction } from "./transactions-fixtures";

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

export function installment({
  number = 3,
  total = 10,
  ...changes
}: Partial<Transaction> & { number?: number; total?: number } = {}): Installment {
  return {
    ...transaction({
      id: "installment-1",
      description: "Loja Exemplo",
      date: "2026-01-14",
      amountCents: -8990,
      ...changes,
    }),
    installment: { number, total },
  };
}
