import type { PluggyAccountType, PluggyTransaction } from "@worker/modules/pluggy/pluggy.client";
import { toMatchText, toSearchText } from "./search-text";
import type { TransactionData } from "./transactions.repository";

const localDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function toTransactionData(
  accountType: PluggyAccountType,
  transaction: PluggyTransaction,
): TransactionData | null {
  const searchText = toSearchText(transaction.description);
  if (!isImported(accountType, transaction, searchText)) {
    return null;
  }

  // What was paid at once may come as the only installment.
  const installment = (transaction.installment?.total ?? 0) > 1 ? transaction.installment : null;
  const cents = Math.round(Math.abs(transaction.amount) * 100);
  return {
    pluggyTransactionId: transaction.id,
    date: dayOf(transaction.date, installment),
    occurredAt: transaction.date,
    amountCents: transaction.type === "DEBIT" ? -cents : cents,
    description: transaction.description,
    searchText,
    matchText: toMatchText(transaction.description),
    installmentNumber: installment?.number ?? null,
    installmentTotal: installment?.total ?? null,
  };
}

function isImported(
  accountType: PluggyAccountType,
  { type, operationType }: PluggyTransaction,
  searchText: string,
) {
  if (accountType !== "credit_card") {
    return type === "DEBIT" && operationType !== "TRANSFERENCIA_SALDO_RESERVADO";
  }
  if (type === "DEBIT" || operationType === "ESTORNO") {
    return true;
  }
  return operationType !== "PAGAMENTO_FATURA" && !searchText.includes("pagamento");
}

// A bank may send the installments after the first one a month late.
function dayOf(date: Date, installment: PluggyTransaction["installment"]) {
  const day = localDay.format(date);
  if (!installment?.purchaseDate) {
    return day;
  }

  const purchaseDay = localDay.format(installment.purchaseDate);
  const [year = 0, month = 0] = purchaseDay.split("-").map(Number);
  const monthIndex = month - 1 + installment.number - 1;
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
  const dayOfMonth = Math.min(Number(day.slice(8)), lastDay.getUTCDate());
  const installmentDay = new Date(Date.UTC(year, monthIndex, dayOfMonth))
    .toISOString()
    .slice(0, 10);
  // The day comes from another month when the bank is late, and may be before the purchase.
  if (installmentDay < purchaseDay) {
    return purchaseDay;
  }
  return installmentDay;
}
