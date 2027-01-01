import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { CategoriesRepository } from "@worker/modules/categories/categories.repository";
import { createPlatform } from "@worker/platform/platform";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { stubClaudeDocument } from "../../../../test/worker/connect-claude";
import { createCategory } from "../../../../test/worker/create-category";
import {
  message,
  type Spender,
  spender,
  type ToolResult,
  today,
} from "../../../../test/worker/mcp-client";
import { saveTransaction } from "../../../../test/worker/save-transaction";

const page = '<!doctype html><html><body><div id="root">view</div></body></html>';
const uri = "ui://arruda-cash/view.html";

const asset = vi.fn<Fetcher["fetch"]>();
const platform = createPlatform(env);
const app = createApp({ ...platform, assets: { fetch: asset } as unknown as Fetcher });

let ana: Spender;
let bruno: Spender;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: today });
  stubClaudeDocument();
  ana = await spender(app, "ana@example.com");
  bruno = await spender(app, "bruno@example.com");
});

afterAll(() => {
  vi.useRealTimers();
});

const call = async (blocks: object[], token = ana.token, more = {}): Promise<ToolResult> =>
  (await message(app, "tools/call", { name: "show_view", arguments: { blocks, ...more } }, token))
    .result;

const blockOf = async (block: object, token?: string) =>
  (await call([block], token)).structuredContent.blocks[0];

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

describe("the view of show_view", () => {
  it("is pointed at by the tool, which only reads", async () => {
    const { result } = await message(app, "tools/list", {}, ana.token);
    const tool = result.tools.find(({ name }: { name: string }) => name === "show_view");

    expect(tool._meta).toMatchObject({ ui: { resourceUri: uri } });
    expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(tool.inputSchema.properties).not.toHaveProperty("userId");
  });

  it("is listed and read from the assets, without asking for any origin", async () => {
    asset.mockResolvedValueOnce(
      new Response(page, { headers: { "content-type": "text/plain; charset=utf-8" } }),
    );

    const listed = await message(app, "resources/list", {}, ana.token);
    const read = await message(app, "resources/read", { uri }, ana.token);

    expect(listed.result.resources).toMatchObject([{ uri, mimeType: "text/html;profile=mcp-app" }]);
    expect(read.result.contents).toEqual([
      {
        uri,
        mimeType: "text/html;profile=mcp-app",
        text: page,
        _meta: { ui: { prefersBorder: false } },
      },
    ]);
    expect(String(asset.mock.calls.at(-1)?.[0])).toBe("http://assets.localhost/mcp-view.txt");
  });

  it.each([
    [
      "the page of the app answers in its place",
      new Response(page, { headers: { "content-type": "text/html" } }),
    ],
    ["the assets fail", new Response("", { status: 500 })],
  ])("is an error, logged once, when %s", async (_, response) => {
    asset.mockResolvedValueOnce(response);
    const console = spyOnConsole();

    const read = await message(app, "resources/read", { uri }, ana.token);
    const lines = console.lines();
    console.restore();

    expect(read.error.message).toBe("The view could not be read");
    expect(lines.filter((line) => line.includes('"failure"'))).toHaveLength(1);
  });
});

describe("the arguments of show_view", () => {
  it.each([
    ["an amount in a block", [{ kind: "totals", totalBRL: 999 }], {}],
    ["amounts of its own", [{ kind: "spending_by_month", months: [{ totalBRL: 999 }] }], {}],
    ["an amount outside of the blocks", [{ kind: "totals" }], { totalBRL: 999 }],
    ["a title that is too long", [{ kind: "totals", title: "x".repeat(61) }], {}],
    ["no block", [], {}],
    ["more than six blocks", Array.from({ length: 7 }, () => ({ kind: "totals" })), {}],
    ["more than twenty rows", [{ kind: "transactions", limit: 21 }], {}],
    ["two ways of saying the period", [{ kind: "totals", lastMonths: 2, from: "2027-01" }], {}],
    [
      "a range that ends before it starts",
      [{ kind: "totals", from: "2027-02", to: "2027-01" }],
      {},
    ],
    [
      "commitments of more than twelve months",
      [{ kind: "commitments_by_month", from: "2027-01", to: "2028-01" }],
      {},
    ],
  ])("refuses %s", async (_, blocks, more) => {
    const result = await call(blocks, ana.token, more);

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
  });
});

describe("the blocks of show_view", () => {
  it("come with the same data as text", async () => {
    const result = await call([{ kind: "totals" }], ana.token, { title: "Resumo" });

    expect(JSON.parse(result.content[0]?.text ?? "")).toEqual(result.structuredContent);
    expect(result.structuredContent).toMatchObject({ currentMonth: "2027-03", title: "Resumo" });
  });

  it("totals the closed months and compares them with another period", async () => {
    const block = await blockOf({
      kind: "totals",
      from: "2027-02",
      compareTo: { from: "2027-01" },
    });

    expect(block).toMatchObject({
      title: "Total",
      period: { from: "2027-02", to: "2027-02", monthCount: 1 },
      filters: { type: "all" },
      totalBRL: 145.5,
      monthlyAverageBRL: 145.5,
      transactionCount: 2,
      previous: { period: { from: "2027-01", to: "2027-01" }, totalBRL: 100 },
    });
  });

  it("says in a code why a period has nothing", async () => {
    await expect(blockOf({ kind: "totals", to: "2026-01" })).resolves.toMatchObject({
      period: { from: "2026-01", to: "2026-01", monthCount: 0, empty: "nothing_in_period" },
      totalBRL: 0,
      monthlyAverageBRL: null,
    });
  });

  it("draws a bar for each month, with the title that was given", async () => {
    await expect(
      blockOf({ kind: "spending_by_month", title: "Variáveis", type: "variable", to: "2027-03" }),
    ).resolves.toMatchObject({
      title: "Variáveis",
      period: { from: "2027-01", to: "2027-03", includesCurrentMonth: true },
      filters: { type: "variable" },
      months: [
        { month: "2027-01", totalBRL: 100 },
        { month: "2027-02", totalBRL: 145.5 },
        { month: "2027-03", totalBRL: 100 },
      ],
    });
  });

  it("stacks what is committed, which is an estimate, from the first month on", async () => {
    const block = await blockOf({ kind: "commitments_by_month" });

    expect(block).toMatchObject({
      title: "Compromissos por mês",
      period: { from: "2027-02", to: "2028-01", monthCount: 12 },
      estimate: true,
    });
    expect(block.months[1]).toEqual({
      month: "2027-03",
      totalBRL: 129.8,
      fixedBillsAndSubscriptionsBRL: 39.9,
      installmentsBRL: 89.9,
    });
    await expect(
      blockOf({ kind: "commitments_by_month", from: "2026-11", to: "2027-01" }),
    ).resolves.toMatchObject({
      period: { from: "2027-01", to: "2027-01", startsAtFirstMonth: true },
    });
  });

  it("breaks a period down by category, with their colors, against another one", async () => {
    await expect(
      blockOf({
        kind: "breakdown",
        by: "category",
        from: "2027-02",
        compareTo: { from: "2027-01" },
      }),
    ).resolves.toMatchObject({
      title: "Por categoria",
      totalBRL: 145.5,
      previous: { totalBRL: 100 },
      groups: [
        {
          id: ana.housing,
          name: "Moradia de ana@example.com",
          color: "blue",
          totalBRL: 100,
          previousTotalBRL: 100,
        },
        { id: "none", name: "Sem categoria", color: null, totalBRL: 45.5, previousTotalBRL: 0 },
      ],
    });
  });

  it("breaks it down by account and card", async () => {
    await expect(blockOf({ kind: "breakdown", by: "account" })).resolves.toMatchObject({
      title: "Por conta",
      groups: [
        {
          id: ana.accountId,
          name: "Banco Exemplo · Conta",
          accountType: "credit_card",
          totalBRL: 245.5,
          monthlyAverageBRL: 122.75,
        },
      ],
    });
  });

  it("lists transactions, with the total of all that match", async () => {
    const block = await blockOf({ kind: "transactions", limit: 2 });

    expect(block).toMatchObject({ title: "Lançamentos", totalCount: 5, totalBRL: 435.4 });
    expect(block.transactions).toEqual([
      {
        date: "2027-03-12",
        name: "Loja Exemplo",
        amountBRL: 89.9,
        category: { name: "Sem categoria", color: null },
        account: "Banco Exemplo · Conta",
        installment: { number: 2, total: 5 },
      },
      {
        date: "2027-03-05",
        name: "Aluguel Fictício",
        amountBRL: 100,
        category: { name: "Moradia de ana@example.com", color: "blue" },
        account: "Banco Exemplo · Conta",
      },
    ]);
    await expect(
      blockOf({ kind: "transactions", search: "padaria", sort: "biggest" }),
    ).resolves.toMatchObject({ totalCount: 1, filters: { search: "padaria" } });
  });
});

describe("a second user", () => {
  const everyBlock = [
    { kind: "totals", compareTo: { from: "2027-01" } },
    { kind: "spending_by_month" },
    { kind: "commitments_by_month" },
    { kind: "breakdown", by: "category" },
    { kind: "breakdown", by: "account" },
    { kind: "transactions" },
  ];

  it("sees nothing of the first in any block", async () => {
    await env.DB.prepare(
      "UPDATE bank_transaction SET amount_cents = amount_cents * 10 WHERE user_id = ?",
    )
      .bind(bruno.person.id)
      .run();

    const result = await call(everyBlock, bruno.token);
    const text = JSON.stringify(result);

    for (const secret of ["ana@example.com", ana.housing, ana.accountId]) {
      expect(text).not.toContain(secret);
    }
    expect(result.structuredContent.blocks[0].totalBRL).toBe(2455);
  });

  it.each([{ categoryId: "of-ana" }, { accountId: "of-ana" }])(
    "is answered as if the %o of the first did not exist",
    async (filter) => {
      const ids =
        "categoryId" in filter ? { categoryId: ana.housing } : { accountId: ana.accountId };
      const result = await call([{ kind: "totals", ...ids }], bruno.token);

      expect(result.isError).toBe(true);
      expect(result.content[0]?.text).toContain("not found");
    },
  );
});

describe("the limits of a view", () => {
  // Workers Free gives 50 queries to a request, and this is the most that six blocks ask for.
  it("stays under the queries that a request may make", async () => {
    const prepare = vi.spyOn(env.DB, "prepare");

    const result = await call(
      Array.from({ length: 6 }, () => ({
        kind: "totals",
        type: "fixed",
        from: "2027-02",
        compareTo: { from: "2027-01" },
      })),
    );
    const queries = prepare.mock.calls.length;
    prepare.mockRestore();

    expect(result.isError).toBeUndefined();
    expect(queries).toBeGreaterThan(12);
    expect(queries).toBeLessThan(50);
  });

  it("shows the twenty biggest categories and sums the others", async () => {
    const categories = new CategoriesRepository(platform.database);
    for (let index = 0; index < 22; index++) {
      const id = await createCategory(ana.person.id);
      const transaction = await saveTransaction(ana.person.id, ana.accountId, {
        date: "2026-12-10",
        amountCents: -(100 + index),
      });
      await env.DB.prepare(
        "INSERT INTO transaction_correction (transaction_id, user_id, category_id) VALUES (?, ?, ?)",
      )
        .bind(transaction, ana.person.id, id)
        .run();
    }
    await expect(categories.listByUser(ana.person.id)).resolves.toHaveLength(23);

    const block = await blockOf({ kind: "breakdown", by: "category", to: "2026-12" });

    expect(block.groups).toHaveLength(20);
    expect(block.others).toMatchObject({ groupCount: 2, totalBRL: 2.01 });
    expect(block.totalBRL).toBe(24.31);
  });

  it("draws the last twelve months of a longer period", async () => {
    await saveTransaction(ana.person.id, ana.accountId, { date: "2025-01-10" });

    await expect(blockOf({ kind: "spending_by_month" })).resolves.toMatchObject({
      period: { from: "2026-03", to: "2027-02", monthCount: 12 },
      onlyTheLastMonths: true,
    });
  });
});

describe("the logs of a view", () => {
  it("have no argument, result or token", async () => {
    const console = spyOnConsole();

    await call([{ kind: "transactions", title: "Título fictício", search: "Padaria" }]);
    const lines = console.lines();
    console.restore();

    expect(lines).toHaveLength(1);
    for (const secret of ["Padaria", "Título fictício", ana.token]) {
      expect(lines.join("\n")).not.toContain(secret);
    }
  });
});
