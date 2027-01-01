import { descriptionOf, type Transaction } from "@/features/transactions/lib/transactions";
import { addMonths, formatMonth, formatMonthName } from "@/global/lib/dates";
import { money } from "@/global/lib/money";
import type { SortColumn } from "@/global/lib/sort";

// The order of the keys is the one in which the kinds are shown.
export const kinds = {
  fixed_bill: {
    name: "Conta fixa",
    group: "Contas fixas",
    shortGroup: "Fixas",
    noun: ["conta fixa", "contas fixas"],
    none: "Nenhuma conta fixa",
    hint: "As contas que você paga todo mês, como aluguel e energia, aparecem aqui.",
  },
  subscription: {
    name: "Assinatura",
    group: "Assinaturas",
    shortGroup: "Assinaturas",
    noun: ["assinatura", "assinaturas"],
    none: "Nenhuma assinatura",
    hint: "Os serviços cobrados todo mês, como streaming e academia, aparecem aqui.",
  },
} as const;

export type CommitmentKind = keyof typeof kinds;

export const commitmentKinds = Object.keys(kinds) as CommitmentKind[];

// The installments come from the bank, so they are not a kind that the user can choose.
export const sections = {
  ...kinds,
  installments: {
    name: "Parcela",
    group: "Parcelas",
    shortGroup: "Parcelas",
    noun: ["parcela", "parcelas"],
    none: "Nenhuma parcela",
    hint: "As compras parceladas no cartão entram aqui sozinhas.",
  },
} as const;

export type SectionKey = keyof typeof sections;

export const sectionKeys = Object.keys(sections) as SectionKey[];

export type CommitmentTab = "all" | SectionKey;

export interface Commitment {
  id: string;
  kind: CommitmentKind;
  name: string;
  amountCents: number;
  dueDay: number | null;
  startMonth: string;
  endMonth: string | null;
}

export type CommitmentData = Omit<Commitment, "id">;

/** A transaction that is one, so that it opens in the same panel. */
export type Installment = Transaction & { installment: { number: number; total: number } };

export interface MonthCommitments {
  hasAny: boolean;
  items: Commitment[];
  installments: Installment[];
}

export interface ShownMonth extends MonthCommitments {
  month: string;
}

export interface CommittedMonth {
  month: string;
  /** Of the fixed bills and subscriptions. */
  billsCents: number;
  installmentsCents: number;
}

export const commitmentsQueryKey = ["commitments"] as const;

export const maxNameLength = 60;

export interface CommitmentRow {
  id: string;
  kind: SectionKey;
  name: string;
  amountCents: number;
  dueDay: number | null;
  /** As `2026-12`. */
  endMonth: string | null;
  /** How the end is told in the open month. */
  end: string;
  /** What it opens: one of the two. */
  commitment?: Commitment;
  installment?: Installment;
}

export interface CommitmentGroup {
  key: SectionKey;
  rows: CommitmentRow[];
}

export function groupRows(shown: ShownMonth | undefined): CommitmentGroup[] {
  return sectionKeys.map((key) => ({ key, rows: shown ? rowsOf(shown, key) : [] }));
}

function rowsOf({ items, installments, month }: ShownMonth, key: SectionKey): CommitmentRow[] {
  if (key === "installments") {
    return installments.map((installment) => {
      const { number, total } = installment.installment;
      // From its date, as the open month may be one the user moved it to.
      const lastMonth = addMonths(installment.date.slice(0, 7), total - number);
      return {
        id: installment.id,
        kind: key,
        name: descriptionOf(installment),
        amountCents: -installment.amountCents,
        dueDay: Number(installment.date.slice(8)),
        endMonth: lastMonth,
        end: describeInstallment(installment.installment, lastMonth, month),
        installment,
      };
    });
  }
  return items
    .filter((commitment) => commitment.kind === key)
    .map((commitment) => ({
      id: commitment.id,
      kind: key,
      name: commitment.name,
      amountCents: commitment.amountCents,
      dueDay: commitment.dueDay,
      endMonth: commitment.endMonth,
      end: describeEndIn(commitment.endMonth, month),
      commitment,
    }));
}

const names = new Intl.Collator("pt-BR", { numeric: true });

export function byDueDayAndName(first: CommitmentRow, second: CommitmentRow) {
  const afterAnyDay = 32;
  return (
    (first.dueDay ?? afterAnyDay) - (second.dueDay ?? afterAnyDay) ||
    names.compare(first.name, second.name)
  );
}

export const sortColumns = {
  name: { label: "Nome", value: ({ name }) => name },
  kind: { label: "Tipo", value: ({ kind }) => sections[kind].name },
  dueDay: {
    label: "Vence",
    labels: { asc: "Vence antes", desc: "Vence depois" },
    value: ({ dueDay }) => dueDay ?? "",
  },
  end: {
    label: "Termina",
    labels: { asc: "Termina antes", desc: "Termina depois" },
    value: ({ endMonth }) => endMonth ?? "",
  },
  amount: {
    label: "Valor",
    numeric: true,
    labels: { desc: "Maior valor", asc: "Menor valor" },
    value: ({ amountCents }) => amountCents,
  },
} satisfies Record<string, SortColumn<CommitmentRow>>;

export type CommitmentSortKey = keyof typeof sortColumns;

export function sumOf(rows: CommitmentRow[]) {
  return rows.reduce((sum, { amountCents }) => sum + amountCents, 0);
}

const list = new Intl.ListFormat("pt-BR");

export function describeSums(groups: CommitmentGroup[]) {
  const sums = groups.map(
    ({ key, rows }) => `${money.format(sumOf(rows) / 100)} em ${sections[key].noun[1]}`,
  );
  return `${list.format(sums)}.`;
}

function describeInstallment(
  { number, total }: Installment["installment"],
  last: string,
  month: string,
) {
  const sameYear = last.slice(0, 4) === month.slice(0, 4);
  return `${number} de ${total}, até ${sameYear ? formatMonthName(last) : formatMonth(last)}`;
}

export function describeEnd(endMonth: string | null) {
  return endMonth ? `Até ${formatMonth(endMonth)}` : "Sem fim";
}

export function describeEndIn(endMonth: string | null, month: string) {
  return endMonth === month ? "Último mês" : describeEnd(endMonth);
}

export function describeDueDay(dueDay: number | null) {
  return dueDay ? `Dia ${dueDay}` : "Sem dia";
}

export function describeSchedule({ dueDay, end }: CommitmentRow) {
  return dueDay ? `${describeDueDay(dueDay)}, ${end.toLowerCase()}` : end;
}

export function describeKindAndSchedule(row: CommitmentRow) {
  const schedule = describeSchedule(row);
  return `${sections[row.kind].name}, ${schedule.charAt(0).toLowerCase()}${schedule.slice(1)}`;
}

export function describeAbsence({ name, startMonth, endMonth }: CommitmentData, month: string) {
  if (startMonth > month) {
    return `${name} começa em ${formatMonth(startMonth)}.`;
  }
  return endMonth && endMonth < month ? `${name} vai até ${formatMonth(endMonth)}.` : undefined;
}
