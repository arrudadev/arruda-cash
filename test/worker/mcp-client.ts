import { env } from "cloudflare:workers";
import type { createApp } from "@worker/app";
import { CommitmentsRepository } from "@worker/modules/commitments/commitments.repository";
import { TransactionsRepository } from "@worker/modules/transactions/transactions.repository";
import { createDatabase } from "@worker/platform/database/database";
import { expect } from "vitest";
import { connectClaude } from "./connect-claude";
import { createAccount } from "./create-account";
import { createCategory } from "./create-category";
import { saveTransaction } from "./save-transaction";
import { type Person, signIn } from "./sign-in";

type App = ReturnType<typeof createApp>;

export interface Spender {
  person: Person;
  token: string;
  accountId: string;
  housing: string;
}

/** The day on which the data of a spender is read, which a test sets as today. */
export const today = new Date("2027-03-15T12:00:00Z");

/** Since January: a rent of 100 a month, a variable expense in February and an installment in March. */
export async function spender(app: App, email: string): Promise<Spender> {
  const database = createDatabase(env.DB);
  const person = await signIn(email);
  const account = await createAccount(person.id, "credit_card");
  const housing = await createCategory(person.id, `Moradia de ${email}`);
  const transactions = new TransactionsRepository(database);
  const save = (date: string, amountCents: number, changes = {}) =>
    saveTransaction(person.id, account.id, {
      date,
      amountCents,
      occurredAt: new Date(`${date}T03:00:00Z`),
      ...changes,
    });
  for (const date of ["2027-01-05", "2027-02-05", "2027-03-05"]) {
    const rent = await save(date, -10000, { description: "Aluguel Fictício" });
    await transactions.correct(person.id, rent, { categoryId: housing });
  }
  await save("2027-02-10", -4550, { description: "Padaria Fictícia" });
  await save("2027-03-12", -8990, {
    description: "Loja Exemplo",
    installmentNumber: 2,
    installmentTotal: 5,
  });
  await new CommitmentsRepository(database).create(person.id, crypto.randomUUID(), {
    kind: "subscription",
    name: `Assinatura de ${email}`,
    amountCents: 3990,
    dueDay: null,
    startMonth: "2027-01",
    endMonth: null,
  });
  const { access_token: token } = await connectClaude(app, person);
  return { person, token, accountId: account.id, housing };
}

export interface ToolResult {
  isError?: boolean;
  content: { text: string }[];
  // biome-ignore lint/suspicious/noExplicitAny: each test reads what it asks for.
  structuredContent?: any;
}

export function post(app: App, body: object, token?: string) {
  return app.request("http://localhost/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });
}

export async function message(app: App, method: string, params: object, token: string) {
  const response = await post(app, { jsonrpc: "2.0", id: 1, method, params }, token);
  expect(response.status).toBe(200);
  const text = await response.text();
  // A client of the older protocol is answered with a stream of one message.
  const data = text.startsWith("{") ? text : (/^data: (.*)$/m.exec(text)?.[1] ?? "");
  return JSON.parse(data);
}
