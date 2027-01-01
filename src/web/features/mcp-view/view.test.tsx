import { InMemoryTransport } from "@modelcontextprotocol/client";
import { AppBridge } from "@modelcontextprotocol/ext-apps/app-bridge";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ViewApp } from "./components/view-app";
import type { ViewBlock } from "./lib/view-data";

let width = 1000;

beforeEach(() => {
  width = 1000;
  // The SDK tells the height of the page in the next frame, which may come after the test closed it.
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe() {
        this.callback(
          [{ contentRect: { width } } as ResizeObserverEntry],
          this as unknown as ResizeObserver,
        );
      }
      unobserve() {}
      disconnect() {}
    },
  );
});

type Bridge = InstanceType<typeof AppBridge>;
type Context = Parameters<Bridge["setHostContext"]>[0];

async function conversation(send: (bridge: Bridge) => unknown, context: Context = {}) {
  const [viewSide, hostSide] = InMemoryTransport.createLinkedPair();
  const bridge = new AppBridge(null, { name: "host", version: "1" }, {}, { hostContext: context });
  bridge.oninitialized = () => void send(bridge);
  await bridge.connect(hostSide);
  render(<ViewApp transport={viewSide} />);
  return bridge;
}

const show = (blocks: ViewBlock[], context?: Context, title?: string) =>
  conversation(
    (bridge) =>
      bridge.sendToolResult({
        content: [],
        structuredContent: { currentMonth: "2027-03", ...(title && { title }), blocks },
      }),
    context,
  );

const region = (name: string) => screen.findByRole("region", { name });

const closed = { from: "2027-01", to: "2027-02", monthCount: 2, includesCurrentMonth: false };
const march = { from: "2027-03", to: "2027-03", monthCount: 1, includesCurrentMonth: true };
const nothing = {
  from: null,
  to: null,
  monthCount: 0,
  includesCurrentMonth: false,
  empty: "nothing_in_period" as const,
};
const all = { type: "all" as const };

const totals: ViewBlock = {
  kind: "totals",
  title: "Total",
  period: march,
  filters: { type: "variable", category: { name: "Mercado" } },
  totalBRL: 300,
  monthlyAverageBRL: 300,
  transactionCount: 2,
  previous: {
    period: { from: "2027-02", to: "2027-02", monthCount: 1, includesCurrentMonth: false },
    filters: all,
    totalBRL: 200,
    monthlyAverageBRL: 200,
    transactionCount: 1,
  },
};

const spending: ViewBlock = {
  kind: "spending_by_month",
  title: "Mês a mês",
  period: closed,
  filters: all,
  months: [
    { month: "2027-01", totalBRL: 1500, transactionCount: 3 },
    { month: "2027-02", totalBRL: 2500.5, transactionCount: 4 },
  ],
};

const commitments: ViewBlock = {
  kind: "commitments_by_month",
  title: "Compromissos por mês",
  period: { from: "2027-02", to: "2027-03", monthCount: 2, includesCurrentMonth: true },
  months: [
    { month: "2027-02", totalBRL: 40, fixedBillsAndSubscriptionsBRL: 40, installmentsBRL: 0 },
    { month: "2027-03", totalBRL: 130, fixedBillsAndSubscriptionsBRL: 40, installmentsBRL: 90 },
  ],
};

const categories: ViewBlock = {
  kind: "breakdown",
  by: "category",
  title: "Por categoria",
  period: march,
  filters: all,
  totalBRL: 1000,
  previous: {
    period: { from: "2027-02", to: "2027-02", monthCount: 1, includesCurrentMonth: false },
    totalBRL: 100,
  },
  groups: [
    ...Array.from({ length: 8 }, (_, index) => ({
      id: `category-${index}`,
      name: `Categoria ${index + 1}`,
      color: "blue",
      totalBRL: 100,
      monthlyAverageBRL: 100,
      previousTotalBRL: index ? 0 : 100,
    })),
    {
      id: "none",
      name: "Sem categoria",
      color: null,
      totalBRL: 150,
      monthlyAverageBRL: 150,
      previousTotalBRL: 0,
    },
  ],
  others: { groupCount: 2, totalBRL: 50, monthlyAverageBRL: 50, previousTotalBRL: 0 },
};

const transactions: ViewBlock = {
  kind: "transactions",
  title: "Maiores gastos",
  period: march,
  filters: { type: "all", search: "loja" },
  sort: "biggest",
  totalCount: 12,
  totalBRL: 900,
  transactions: [
    {
      date: "2027-03-12",
      countsInMonth: "2027-04",
      name: "Loja Exemplo",
      amountBRL: 89.9,
      category: { name: "Mercado", color: "teal" },
      account: "Banco Exemplo · Cartão",
      installment: { number: 2, total: 5 },
    },
    {
      date: "2027-03-10",
      name: "Loja Fictícia",
      amountBRL: -10,
      category: { name: "Sem categoria", color: null },
      account: "Banco Exemplo · Conta",
    },
  ],
};

describe("the totals", () => {
  it("say what they are of and compare with the other period", async () => {
    await show([totals], undefined, "Resumo de março");

    const total = within(await region("Total"));
    expect(total.getByText("R$ 300,00")).toBeInTheDocument();
    expect(
      total.getByText("Março de 2027 · inclui o mês em andamento · Variáveis · Mercado"),
    ).toBeInTheDocument();
    expect(total.getByText("R$ 100,00 a mais que em fevereiro de 2027 (R$ 200,00).")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Resumo de março" })).toBeInTheDocument();
  });

  it("compare periods of different lengths by their monthly averages", async () => {
    await show([
      {
        ...totals,
        period: closed,
        monthlyAverageBRL: 150,
        previous: { ...totals.previous, period: march, monthlyAverageBRL: 200 } as never,
      },
    ]);

    const total = within(await region("Total"));
    expect(total.getByText("Média de R$ 150,00 por mês")).toBeInTheDocument();
    expect(
      total.getByText("Por mês, R$ 50,00 a menos que a média de março de 2027 (R$ 200,00)."),
    ).toBeInTheDocument();
  });

  it("say why there is nothing", async () => {
    await show([{ ...totals, period: nothing, previous: undefined }]);

    expect(await screen.findByText("Não há lançamentos nesse período.")).toBeInTheDocument();
  });
});

describe("the bars by month", () => {
  it("tell what the chosen bar is worth", async () => {
    const user = userEvent.setup();
    await show([spending]);

    const chart = within(await region("Mês a mês"));
    expect(chart.getByText("Janeiro a fevereiro de 2027 · 2 meses")).toBeInTheDocument();
    expect(chart.getByText("Em fevereiro de 2027: R$ 2.500,50.")).toBeInTheDocument();

    await user.click(chart.getByRole("button", { name: /^Janeiro de 2027:/ }));

    expect(chart.getByText("Em janeiro de 2027: R$ 1.500,00.")).toBeInTheDocument();
    expect(chart.getByText("1.500")).toBeInTheDocument();
    expect(chart.getByText("2.501")).toBeInTheDocument();
  });

  it("write only the chosen value where there is no room for all", async () => {
    width = 80;
    await show([spending]);

    const chart = within(await region("Mês a mês"));
    expect(chart.getByText("2.501")).toBeInTheDocument();
    expect(chart.queryByText("1.500")).not.toBeInTheDocument();
  });

  it("stack what is committed, open in the current month and say that it is an estimate", async () => {
    await show([commitments]);

    const chart = within(await region("Compromissos por mês"));
    expect(chart.getByText(/estimativa/)).toBeInTheDocument();
    expect(
      chart.getByText(
        "Em março de 2027: R$ 130,00, sendo R$ 90,00 em parcelas e R$ 40,00 em contas fixas e assinaturas.",
      ),
    ).toBeInTheDocument();
    expect(chart.getByText("Parcelas")).toBeInTheDocument();
  });

  it("have a message in place of bars without anything", async () => {
    await show([
      { ...spending, period: nothing, months: [] },
      {
        ...commitments,
        months: commitments.months.map((month) => ({ ...month, totalBRL: 0 })),
      },
    ]);

    expect(await screen.findByText("Não há lançamentos nesse período.")).toBeInTheDocument();
    expect(screen.getByText("Nada comprometido nesse período.")).toBeInTheDocument();
  });
});

describe("the breakdown", () => {
  it("shows the biggest categories, against the other period, and then all", async () => {
    const user = userEvent.setup();
    await show([categories]);

    const breakdown = within(await region("Por categoria"));
    expect(breakdown.getAllByRole("listitem")).toHaveLength(8);
    expect(breakdown.getByText(/total de R\$ 1\.000,00/)).toBeInTheDocument();
    expect(breakdown.getByText("fev/27")).toBeInTheDocument();

    await user.click(breakdown.getByRole("button", { name: "Ver todas (10)" }));

    expect(breakdown.getAllByRole("listitem")).toHaveLength(10);
    expect(breakdown.getByText("Sem categoria")).toHaveClass("text-warning");
    expect(breakdown.getByText("Outras (2)")).toBeInTheDocument();
    expect(breakdown.getByText("15%")).toBeInTheDocument();
  });

  it("shows accounts and cards with their icons", async () => {
    await show([
      {
        ...categories,
        by: "account",
        title: "Por conta",
        previous: undefined,
        others: undefined,
        groups: [
          {
            id: "account",
            name: "Banco Exemplo · Cartão",
            accountType: "credit_card",
            totalBRL: 1000,
            monthlyAverageBRL: 1000,
          },
        ],
      },
    ]);

    const breakdown = within(await region("Por conta"));
    expect(breakdown.getByText("Banco Exemplo · Cartão")).toBeInTheDocument();
    expect(breakdown.getByText("100%")).toBeInTheDocument();
    expect(breakdown.queryByRole("button")).not.toBeInTheDocument();
  });

  it("has a message without anything spent", async () => {
    await show([{ ...categories, groups: [], others: undefined }]);

    expect(await screen.findByText("Nada gasto nesse período.")).toBeInTheDocument();
  });
});

describe("the transactions", () => {
  it("are a table that only reads, where there is room", async () => {
    await show([transactions]);

    const list = within(await region("Maiores gastos"));
    expect(list.getByRole("table")).toBeInTheDocument();
    expect(list.getByText("Loja Exemplo")).toBeInTheDocument();
    expect(list.getByText("2 de 5")).toBeInTheDocument();
    expect(list.getByText("Conta em abril")).toBeInTheDocument();
    expect(list.getByText("−R$ 89,90")).toBeInTheDocument();
    expect(list.getByText("+R$ 10,00")).toBeInTheDocument();
    expect(list.getByText("Mercado")).toBeInTheDocument();
    expect(list.getByText("Mostrando os maiores: 2 de 12.")).toBeInTheDocument();
    expect(list.getByText(/12 lançamentos · total de R\$ 900,00/)).toBeInTheDocument();
    expect(list.queryByRole("button")).not.toBeInTheDocument();
  });

  it("are rows where there is no room for the columns", async () => {
    width = 400;
    await show([transactions]);

    const list = within(await region("Maiores gastos"));
    expect(list.queryByRole("table")).not.toBeInTheDocument();
    expect(list.getAllByRole("listitem")).toHaveLength(2);
    expect(list.queryByRole("button")).not.toBeInTheDocument();
  });

  it("have a message when nothing is found", async () => {
    await show([{ ...transactions, totalCount: 0, totalBRL: 0, transactions: [] }]);

    expect(await screen.findByText("Nenhum lançamento encontrado.")).toBeInTheDocument();
  });
});

describe("the view", () => {
  it("waits for the result", async () => {
    await conversation(() => {});

    expect(screen.getByRole("status", { name: "Carregando" })).toBeInTheDocument();
  });

  it.each([
    [
      "the tool fails",
      (bridge: Bridge) =>
        bridge.sendToolResult({ isError: true, content: [{ type: "text", text: "secret" }] }),
    ],
    ["the answer is not a view", (bridge: Bridge) => bridge.sendToolResult({ content: [] })],
    ["the call is cancelled", (bridge: Bridge) => bridge.sendToolCancelled({})],
  ])("says that it could not be made when %s", async (_, send) => {
    await conversation(send);

    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível montar o painel.");
    expect(screen.queryByText("secret")).not.toBeInTheDocument();
  });

  it("takes the color scheme of the conversation, to stay transparent around the card", async () => {
    const bridge = await show([totals], { theme: "light" });

    await waitFor(() => expect(document.documentElement.style.colorScheme).toBe("light"));

    bridge.setHostContext({ theme: "dark" });

    await waitFor(() => expect(document.documentElement.style.colorScheme).toBe("dark"));
  });

  it("goes to full screen and back where the conversation offers it", async () => {
    const user = userEvent.setup();
    const [viewSide, hostSide] = InMemoryTransport.createLinkedPair();
    const bridge = new AppBridge(
      null,
      { name: "host", version: "1" },
      {},
      { hostContext: { availableDisplayModes: ["inline", "fullscreen"], displayMode: "inline" } },
    );
    bridge.onrequestdisplaymode = async ({ mode }) => ({ mode });
    await bridge.connect(hostSide);
    render(<ViewApp transport={viewSide} />);

    await user.click(await screen.findByRole("button", { name: "Ver em tela cheia" }));
    await user.click(await screen.findByRole("button", { name: "Sair da tela cheia" }));

    expect(await screen.findByRole("button", { name: "Ver em tela cheia" })).toBeInTheDocument();
  });

  it("offers no full screen where the conversation has none", async () => {
    await show([totals]);

    await region("Total");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
