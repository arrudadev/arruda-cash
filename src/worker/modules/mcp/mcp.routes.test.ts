import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createAuth } from "@worker/modules/auth/auth";
import { CommitmentsRepository } from "@worker/modules/commitments/commitments.repository";
import { ImportStartRepository } from "@worker/modules/transactions/import-start.repository";
import { SpendingRepository } from "@worker/modules/transactions/spending.repository";
import { TransactionsRepository } from "@worker/modules/transactions/transactions.repository";
import { createDatabase } from "@worker/platform/database/database";
import { createPlatform } from "@worker/platform/platform";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { connectClaude, stubClaudeDocument } from "../../../../test/worker/connect-claude";
import { createAccount } from "../../../../test/worker/create-account";
import { createCategory } from "../../../../test/worker/create-category";
import { saveTransaction } from "../../../../test/worker/save-transaction";
import { type Person, signIn } from "../../../../test/worker/sign-in";

const platform = createPlatform(env);
const app = createApp(platform);
const database = createDatabase(env.DB);

interface Spender {
  person: Person;
  token: string;
  accountId: string;
  housing: string;
}

let ana: Spender;
let bruno: Spender;

/** Since January: a fixed rent of 100 a month, a variable expense in February and an installment in March. */
async function spender(email: string): Promise<Spender> {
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

const today = new Date("2027-03-15T12:00:00Z");

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: today });
  stubClaudeDocument();
  ana = await spender("ana@example.com");
  bruno = await spender("bruno@example.com");
});

afterAll(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.setSystemTime(today);
});

function post(body: object, token?: string) {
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

async function rpc(method: string, params: object, token = ana.token) {
  const response = await post({ jsonrpc: "2.0", id: 1, method, params }, token);
  expect(response.status).toBe(200);
  const text = await response.text();
  // A client of the older protocol is answered with a stream of one message.
  const data = text.startsWith("{") ? text : (/^data: (.*)$/m.exec(text)?.[1] ?? "");
  return JSON.parse(data).result;
}

interface ToolResult {
  isError?: boolean;
  content: { text: string }[];
  // biome-ignore lint/suspicious/noExplicitAny: each test reads what it asks for.
  structuredContent?: any;
}

const call = (name: string, args: object = {}, token?: string): Promise<ToolResult> =>
  rpc("tools/call", { name, arguments: args }, token);

const answerOf = async (name: string, args?: object, token?: string) =>
  (await call(name, args, token)).structuredContent;

describe("the protocol", () => {
  it("tells how to read the answers when a client starts", async () => {
    const result = await rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });

    expect(result.serverInfo).toMatchObject({ name: "arruda-cash" });
    expect(result.instructions).toContain("BRL");
  });

  it("lists four tools that only read", async () => {
    const { tools } = await rpc("tools/list", {});

    expect(tools.map(({ name }: { name: string }) => name)).toEqual([
      "get_spending",
      "list_transactions",
      "get_commitments",
      "list_categories_and_accounts",
    ]);
    for (const tool of tools) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
      expect(tool.inputSchema.properties).not.toHaveProperty("userId");
    }
  });
});

describe("get_spending", () => {
  it("averages the closed months of a category", async () => {
    await expect(answerOf("get_spending", { categoryId: ana.housing })).resolves.toMatchObject({
      period: { from: "2027-01", to: "2027-02", monthCount: 2, includesCurrentMonth: false },
      filters: { category: { name: "Moradia de ana@example.com" }, type: "all" },
      totalBRL: 200,
      monthlyAverageBRL: 100,
      transactionCount: 2,
    });
  });

  it("counts a month without anything as zero, and says when there are fewer months", async () => {
    const answer = await answerOf("get_spending", { lastMonths: 12, type: "variable" });

    expect(answer).toMatchObject({
      period: { months: ["2027-01", "2027-02"] },
      totalBRL: 245.5,
      monthlyAverageBRL: 122.75,
    });
    expect(answer.period.notes).toEqual([
      "There is nothing before 2027-01, so the period starts there.",
    ]);
  });

  it.each([
    [
      "month",
      [
        { month: "2027-01", totalBRL: 100, transactionCount: 1 },
        { month: "2027-02", totalBRL: 145.5, transactionCount: 2 },
        { month: "2027-03", totalBRL: 189.9, transactionCount: 2 },
      ],
    ],
    [
      "category",
      [
        { name: "Moradia de ana@example.com", totalBRL: 300, monthlyAverageBRL: 100 },
        { id: "none", name: "Sem categoria", totalBRL: 135.4 },
      ],
    ],
    ["account", [{ name: "Banco Exemplo · Conta", totalBRL: 435.4, transactionCount: 5 }]],
    [
      "type",
      [
        { id: "fixed", name: "Fixos", totalBRL: 89.9 },
        { id: "variable", name: "Variáveis", totalBRL: 345.5 },
      ],
    ],
  ])("groups by %s", async (groupBy, groups) => {
    const answer = await answerOf("get_spending", { from: "2027-01", to: "2027-03", groupBy });

    expect(answer).toMatchObject({ totalBRL: 435.4, transactionCount: 5, groups });
  });

  it("counts as fixed what is in a category marked as a commitment", async () => {
    await env.DB.prepare("UPDATE category SET commitment = 1 WHERE id = ?").bind(ana.housing).run();

    await expect(
      answerOf("get_spending", { from: "2027-01", to: "2027-03", type: "fixed" }),
    ).resolves.toMatchObject({ totalBRL: 389.9, filters: { type: "fixed" } });

    await env.DB.prepare("UPDATE category SET commitment = 0 WHERE id = ?").bind(ana.housing).run();
  });

  it("starts at the month that the user imports from", async () => {
    const starts = new ImportStartRepository(database);
    await env.DB.prepare("INSERT INTO import_start (user_id, month) VALUES (?, '2027-02')")
      .bind(ana.person.id)
      .run();

    await expect(answerOf("get_spending", {})).resolves.toMatchObject({
      period: { months: ["2027-02"] },
    });
    await expect(starts.find(bruno.person.id)).resolves.toBeUndefined();

    await env.DB.prepare("DELETE FROM import_start WHERE user_id = ?").bind(ana.person.id).run();
  });

  it("refuses two ways of saying the period at once", async () => {
    const result = await call("get_spending", { lastMonths: 2, from: "2027-01" });

    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toContain("lastMonths");
  });
});

describe("a range that ends before it starts", () => {
  it.each(["get_spending", "list_transactions"])(
    "is an error of %s, and not a period without anything",
    async (name) => {
      const result = await call(name, { from: "2027-02", to: "2027-01" });

      expect(result).toMatchObject({
        isError: true,
        content: [{ text: "to: Must not be before 'from'" }],
      });
    },
  );
});

describe("list_transactions", () => {
  it("lists a page with the total of everything found", async () => {
    await expect(answerOf("list_transactions", { pageSize: 2 })).resolves.toMatchObject({
      period: { from: "2027-01", to: "2027-03", includesCurrentMonth: true },
      page: 1,
      totalPages: 3,
      totalCount: 5,
      totalBRL: 435.4,
      transactions: [
        {
          date: "2027-03-12",
          name: "Loja Exemplo",
          amountBRL: 89.9,
          type: "fixed",
          installment: "2/5",
          category: { name: "Sem categoria" },
          account: { name: "Banco Exemplo · Conta" },
        },
        { date: "2027-03-05", name: "Aluguel Fictício", type: "variable" },
      ],
    });
  });

  it("searches, and shows the name that the user gave along with that of the bank", async () => {
    await env.DB.prepare(
      `UPDATE bank_transaction SET own_description = 'Pão', own_search_text = 'pao', own_month = '2027-01'
       WHERE user_id = ? AND description = 'Padaria Fictícia'`,
    )
      .bind(ana.person.id)
      .run();

    await expect(answerOf("list_transactions", { search: "Pão" })).resolves.toMatchObject({
      filters: { search: "Pão" },
      transactions: [
        {
          date: "2027-02-10",
          countsInMonth: "2027-01",
          name: "Pão",
          bankDescription: "Padaria Fictícia",
        },
      ],
    });
  });
});

describe("get_commitments", () => {
  it("answers each month with what was typed and the installments", async () => {
    await expect(
      answerOf("get_commitments", { from: "2027-03", to: "2027-04" }),
    ).resolves.toMatchObject({
      months: [
        {
          month: "2027-03",
          totalBRL: 129.8,
          fixedBillsAndSubscriptionsBRL: 39.9,
          installmentsBRL: 89.9,
          fixedBillsAndSubscriptions: [
            { name: "Assinatura de ana@example.com", estimatedAmountBRL: 39.9 },
          ],
          installments: [{ name: "Loja Exemplo", amountBRL: 89.9, installment: "2/5" }],
        },
        { month: "2027-04", totalBRL: 39.9, installments: [] },
      ],
    });
  });

  it("is about the current month without one", async () => {
    await expect(answerOf("get_commitments")).resolves.toMatchObject({
      months: [{ month: "2027-03" }],
    });
  });

  it.each([
    { from: "2027-03", to: "2027-02" },
    { from: "2027-01", to: "2028-01" },
  ])("refuses the range $from to $to", async (range) => {
    const result = await call("get_commitments", range);

    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toContain("to:");
  });
});

describe("list_categories_and_accounts", () => {
  it("tells the IDs by name, and which months have data", async () => {
    await expect(answerOf("list_categories_and_accounts")).resolves.toMatchObject({
      categories: expect.arrayContaining([
        { id: ana.housing, name: "Moradia de ana@example.com", isFixed: false },
        { id: "none", name: "Sem categoria", isFixed: false },
      ]),
      accounts: [{ id: ana.accountId, name: "Conta", bank: "Banco Exemplo", type: "credit_card" }],
      months: { first: "2027-01", current: "2027-03", lastClosed: "2027-02" },
    });
  });
});

describe("a second user", () => {
  it("sees nothing of the first in any tool", async () => {
    const answers = await Promise.all([
      call("get_spending", { groupBy: "category" }, bruno.token),
      call("get_spending", { groupBy: "account" }, bruno.token),
      call("list_transactions", {}, bruno.token),
      call("get_commitments", {}, bruno.token),
      call("list_categories_and_accounts", {}, bruno.token),
    ]);
    const text = JSON.stringify(answers);

    for (const secret of ["ana@example.com", ana.housing, ana.accountId]) {
      expect(text).not.toContain(secret);
    }
    expect(answers[2].structuredContent.totalCount).toBe(5);
  });

  it.each(["get_spending", "list_transactions"])(
    "is answered by %s as if the category and the account of the first did not exist",
    async (name) => {
      const category = await call(name, { categoryId: ana.housing }, bruno.token);
      const account = await call(name, { accountId: ana.accountId }, bruno.token);

      expect(category).toMatchObject({
        isError: true,
        content: [{ text: "Category not found. Use list_categories_and_accounts." }],
      });
      expect(account).toMatchObject({
        isError: true,
        content: [{ text: "Account not found. Use list_categories_and_accounts." }],
      });
    },
  );

  it("is not reached by a user ID among the arguments", async () => {
    const answer = await answerOf("get_spending", { userId: ana.person.id }, bruno.token);

    expect(answer?.totalBRL ?? 0).not.toBe(0);
    await expect(
      answerOf("list_categories_and_accounts", { userId: ana.person.id }, bruno.token),
    ).resolves.toMatchObject({ accounts: [{ id: bruno.accountId }] });
  });
});

describe("the access token", () => {
  const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
  const auth = createAuth({
    ...platform,
    config: platform.config.auth,
    fetchClientDocument: fetch,
  });

  async function sign(changes: Record<string, unknown> = {}) {
    const now = Math.floor(Date.now() / 1000);
    const { token } = await auth.api.signJWT({
      body: {
        payload: {
          sub: ana.person.id,
          aud: "http://localhost/mcp",
          iss: "http://localhost/api/auth",
          azp: "https://claude.ai/oauth/mcp-oauth-client-metadata",
          scope: "expenses:read",
          iat: now,
          exp: now + 600,
          ...changes,
        },
      },
    });
    return token;
  }

  async function expectRefused(token: string | undefined) {
    const response = await post(list, token);

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      'resource_metadata="http://localhost/.well-known/oauth-protected-resource/mcp"',
    );
  }

  it("tells who has none where to get one", async () => {
    await expectRefused(undefined);
  });

  it("is not replaced by the session of the web app", async () => {
    const response = await app.request("http://localhost/mcp", {
      method: "POST",
      headers: { cookie: ana.person.cookie, "content-type": "application/json" },
      body: JSON.stringify(list),
    });

    expect(response.status).toBe(401);
  });

  it("is accepted with everything right", async () => {
    const response = await post(list, await sign());

    expect(response.status).toBe(200);
  });

  it("expires", async () => {
    vi.setSystemTime(today.getTime() + 2 * 60 * 60 * 1000);

    await expectRefused(ana.token);
  });

  it("is refused when its content was changed", async () => {
    const [header, payload, signature] = ana.token.split(".");
    const claims = JSON.parse(atob((payload ?? "").replaceAll("-", "+").replaceAll("_", "/")));
    const changed = btoa(JSON.stringify({ ...claims, sub: bruno.person.id }))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");

    await expectRefused(`${header}.${changed}.${signature}`);
  });

  it.each([
    ["is for another address", { aud: "http://localhost/other" }],
    ["is of another issuer", { iss: "https://example.com/api/auth" }],
  ])("is refused when it %s", async (_, changes) => {
    await expectRefused(await sign(changes));
  });

  it("is refused without the scope to read", async () => {
    const response = await post(list, await sign({ scope: "offline_access" }));

    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain("insufficient_scope");
  });

  it("is the only thing read about who asks", async () => {
    const response = await post(
      { jsonrpc: "2.0", id: 1, method: "tools/list", userId: bruno.person.id },
      "not-a-token",
    );

    expect(response.status).toBe(401);
  });
});

describe("the logs", () => {
  function spyOnConsole() {
    const spies = (["error", "warn", "info", "debug", "log"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    return {
      lines: () => spies.flatMap((spy) => spy.mock.calls.map((args) => args.join(" "))),
      restore: () => {
        for (const spy of spies) {
          spy.mockRestore();
        }
      },
    };
  }

  it("has the user and no argument, result or token", async () => {
    const console = spyOnConsole();

    await call("list_transactions", { search: "Padaria" });
    await call("get_spending", { categoryId: "unknown-category" });
    const lines = console.lines();
    console.restore();

    expect(lines).toHaveLength(2);
    expect(lines.join("\n")).toContain(ana.person.id);
    for (const secret of ["Padaria", "unknown-category", ana.token]) {
      expect(lines.join("\n")).not.toContain(secret);
    }
  });

  it("has a failed query once, without its parameters, and the client is not told why", async () => {
    const original = SpendingRepository.prototype.list;
    const broken = vi
      .spyOn(SpendingRepository.prototype, "list")
      .mockImplementation(async function (this: SpendingRepository, userId, filter, ids, query) {
        await database.run(`SELECT * FROM nothing WHERE '${query.searchText}' = ''`);
        return original.call(this, userId, filter, ids, query);
      });
    const console = spyOnConsole();

    const result = await call("list_transactions", { search: "Padaria" });
    const lines = console.lines();
    console.restore();
    broken.mockRestore();

    expect(result).toEqual({
      isError: true,
      content: [{ type: "text", text: "The request could not be answered. Try again." }],
    });
    expect(lines.filter((line) => line.includes('"failure"'))).toHaveLength(1);
  });

  it("has nothing of a request that the protocol refuses", async () => {
    const console = spyOnConsole();

    const response = await post({ not: "a message" }, ana.token);
    const lines = console.lines();
    console.restore();

    expect(response.status).toBeLessThan(500);
    expect(lines.join("\n")).not.toContain('"failure"');
  });
});
