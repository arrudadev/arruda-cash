import { formatMonth } from "@/global/lib/dates";
import { money } from "@/global/lib/money";

/** What each kind is called, in the order they are shown. */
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

export type CommitmentTab = "all" | CommitmentKind;

export interface Commitment {
  id: string;
  kind: CommitmentKind;
  name: string;
  /** An estimate of what it costs each month. */
  amountCents: number;
  dueDay: number | null;
  startMonth: string;
  endMonth: string | null;
}

export type CommitmentData = Omit<Commitment, "id">;

export interface MonthCommitments {
  hasAny: boolean;
  items: Commitment[];
}

export const commitmentsQueryKey = ["commitments"] as const;

export const maxNameLength = 60;

export function sumOf(items: Commitment[]) {
  return items.reduce((sum, { amountCents }) => sum + amountCents, 0);
}

export interface CommitmentGroup {
  kind: CommitmentKind;
  items: Commitment[];
}

export function groupByKind(items: Commitment[]): CommitmentGroup[] {
  return commitmentKinds.map((kind) => ({
    kind,
    items: items.filter((item) => item.kind === kind),
  }));
}

const list = new Intl.ListFormat("pt-BR");

export function describeSums(groups: CommitmentGroup[]) {
  const sums = groups.map(
    ({ kind, items }) => `${money.format(sumOf(items) / 100)} em ${kinds[kind].noun[1]}`,
  );
  return `${list.format(sums)}.`;
}

export function describeEnd(endMonth: string | null) {
  return endMonth ? `Até ${formatMonth(endMonth)}` : "Sem fim";
}

/** As `describeEnd`, seen from a month in which it counts. */
export function describeEndIn(endMonth: string | null, month: string) {
  return endMonth === month ? "Último mês" : describeEnd(endMonth);
}

export function describeDueDay(dueDay: number | null) {
  return dueDay ? `Dia ${dueDay}` : "Sem dia";
}

export function describeSchedule({ dueDay, endMonth }: Commitment, month: string) {
  const end = describeEndIn(endMonth, month);
  return dueDay ? `${describeDueDay(dueDay)}, ${end.toLowerCase()}` : end;
}

/** Why what was saved does not show in the month, or `undefined` when it does. */
export function describeAbsence({ name, startMonth, endMonth }: CommitmentData, month: string) {
  if (startMonth > month) {
    return `${name} começa em ${formatMonth(startMonth)}.`;
  }
  return endMonth && endMonth < month ? `${name} vai até ${formatMonth(endMonth)}.` : undefined;
}
