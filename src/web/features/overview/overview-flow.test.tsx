import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "@/routes";
import {
  account,
  overview as accountsOverview,
  bank,
} from "../../../../test/web/accounts-fixtures";
import { category } from "../../../../test/web/categories-fixtures";
import { commitment, installment } from "../../../../test/web/commitments-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderRouter } from "../../../../test/web/render-app";
import { syncStatus } from "../../../../test/web/sync-fixtures";
import { transaction } from "../../../../test/web/transactions-fixtures";
import { stubMobileViewport } from "../../../../test/web/viewport";

let api: ReturnType<typeof fakeApi>;
let router: ReturnType<typeof createMemoryRouter>;

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 0, 20, 12));
  api = fakeApi();
  api.categories = [category(), category({ id: "category-2", name: "Lazer", color: "teal" })];
  api.transactions = [
    transaction({ id: "1", amountCents: -30000, categoryId: "category-1" }),
    transaction({ id: "2", amountCents: -10000, categoryId: "category-2" }),
    transaction({ id: "3", amountCents: -5000, description: "Padaria Exemplo" }),
    transaction({ id: "4", amountCents: -5000 }),
    transaction({ id: "5", date: "2025-12-10", amountCents: -20000, categoryId: "category-1" }),
    transaction({ id: "6", date: "2025-12-11", amountCents: -4000, needsReview: true }),
  ];
  api.commitments = [commitment()];
  api.installments = [installment()];
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
  toast.dismiss();
});

const loaded = () =>
  waitFor(() => {
    expect(screen.queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument();
    expect(document.querySelector("[aria-busy=true]")).not.toBeInTheDocument();
  });

async function open(address = "/") {
  router = createMemoryRouter(routes, { initialEntries: [address] });
  const user = renderRouter(router);
  await screen.findByRole("heading", { level: 1 });
  await loaded();
  return user;
}

const main = () => within(screen.getByRole("main"));
const location = () => router.state.location.pathname + router.state.location.search;
const spent = (month = "janeiro") =>
  main().getByRole("link", { name: new RegExp(`^Gastos em ${month}`) });
const committed = (month = "janeiro") =>
  main().getByRole("link", { name: new RegExp(`^Comprometido em ${month}`) });
const categories = () => within(main().getByRole("region", { name: "Por categoria" }));
const rows = () =>
  categories()
    .getAllByRole("listitem")
    .map((item) => item.textContent?.replace(/\s/g, " "));
const asked = () => api.requests.map(({ path }) => path);
const history = () => within(main().getByRole("region", { name: "Mês a mês" }));
const bars = () =>
  history()
    .getAllByRole("link")
    .map((link) => link.getAttribute("aria-label")?.replace(/\s/g, " "));
const values = () =>
  history()
    .getAllByRole("link")
    .map((link) => link.textContent);

const accounts = () => within(main().getByRole("region", { name: "Por conta e cartão" }));
const accountLines = () =>
  accounts()
    .getAllByRole("heading", { level: 3 })
    .flatMap((heading) => {
      const rows = within(heading.parentElement as HTMLElement).getAllByRole("listitem");
      return [heading, ...rows].map((line) => line.textContent?.replace(/\s/g, " "));
    });

const biggest = () => within(main().getByRole("region", { name: "Maiores gastos" }));
const expenses = () =>
  biggest()
    .queryAllByRole("listitem")
    .map((item) => item.textContent?.replace(/\s/g, " "));

async function ignore(user: UserEvent, description: string) {
  await user.click(biggest().getByRole("button", { name: description }));
  const panel = within(await screen.findByRole("dialog"));
  await user.click(panel.getByRole("switch", { name: "Contar nos totais" }));
  await user.click(panel.getByRole("combobox", { name: "Motivo" }));
  await user.click(await screen.findByRole("option", { name: "Repasse" }));
  await user.click(panel.getByRole("button", { name: "Salvar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}

async function chooseMonth(user: UserEvent, month: string) {
  await user.click(screen.getByRole("button", { name: /^Mês: / }));
  const months = within(await screen.findByRole("dialog", { name: "Escolher mês" }));
  await user.click(months.getByRole("button", { name: month }));
  await loaded();
}

describe("overview page", () => {
  it("shows gray blocks while loading", async () => {
    api.respond("GET /api/overview", () => new Promise<Response>(() => {}));
    router = createMemoryRouter(routes, { initialEntries: ["/"] });
    renderRouter(router);

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Visão geral");
    expect(main().getByRole("status", { name: "Carregando" })).toBeInTheDocument();
  });

  it.each(["overview", "commitments", "categories", "accounts"])(
    "offers to try again when the %s do not load",
    async (path) => {
      api.fail(`GET /api/${path}`, 400);
      const user = await open();
      api.responses.clear();

      await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

      expect(await categories().findByRole("link", { name: /^Mercado/ })).toBeInTheDocument();
    },
  );

  it("asks for the current month and shows what was spent apart from what is committed", async () => {
    await open();

    expect(asked()).toContain("/api/overview?month=2026-01&until=2026-01");
    expect(asked()).toContain("/api/commitments?month=2026-01");
    expect(spent()).toHaveTextContent("R$ 500,00");
    expect(spent()).toHaveTextContent("Dezembro fechou em R$ 200,00.");
    expect(committed()).toHaveTextContent("R$ 2.189,90");
    expect(committed()).toHaveTextContent(
      "R$ 2.100,00 em contas fixas, R$ 0,00 em assinaturas e R$ 89,90 em parcelas.",
    );
    expect(screen.getByRole("button", { name: "Mês: janeiro de 2026" })).toBeInTheDocument();
  });

  it.each([
    [-30000, "R$ 100,00 a mais que em novembro."],
    [-10000, "R$ 100,00 a menos que em novembro."],
    [-20000, "Igual a novembro."],
  ])("compares a month that is over, of %i cents", async (amountCents, text) => {
    api.transactions = [
      transaction({ id: "1", date: "2025-12-10", amountCents }),
      transaction({ id: "2", date: "2025-11-10", amountCents: -20000 }),
    ];

    await open("/?month=2025-12");

    expect(spent("dezembro")).toHaveTextContent(text);
  });

  it.each([
    ["a month to come", "/?month=2026-02", "fevereiro"],
    ["a month with nothing before it", "/?month=2025-12", "dezembro"],
  ])("compares nothing in %s", async (_, address, month) => {
    api.transactions = [transaction({ date: "2025-12-10" })];

    await open(address);

    expect(spent(month)).not.toHaveTextContent(/fechou|que em|Igual/);
  });

  it("changes the month, which goes to the address unless it is the current one", async () => {
    const user = await open();

    await chooseMonth(user, "fevereiro de 2026");

    expect(location()).toBe("/?month=2026-02");
    expect(asked()).toContain("/api/overview?month=2026-02&until=2026-02");
    expect(spent("fevereiro")).toBeInTheDocument();

    await chooseMonth(user, "janeiro de 2026");

    expect(location()).toBe("/");
  });

  it("dims the month shown while the next one loads", async () => {
    const user = await open("/?month=2025-12");
    api.respond("GET /api/overview", () => new Promise<Response>(() => {}));

    await user.click(screen.getByRole("button", { name: /^Mês: / }));
    const months = within(await screen.findByRole("dialog", { name: "Escolher mês" }));
    await user.click(months.getByRole("button", { name: "novembro de 2025" }));

    expect(location()).toBe("/?month=2025-11");
    expect(spent("dezembro")).toBeInTheDocument();
    expect(document.querySelector("[aria-busy=true]")).toBeInTheDocument();
  });

  it("lists the categories from the biggest, with the month before", async () => {
    await open();

    expect(rows()).toEqual([
      "MercadoR$ 300,0060%Em dezembro: R$ 200,00",
      "LazerR$ 100,0020%Em dezembro: R$ 0,00",
      "Sem categoriaR$ 100,0020%Em dezembro: R$ 0,00",
    ]);
  });

  it("shows what gave money back with a plus and no share, and what only had the month before", async () => {
    api.transactions = [
      transaction({ id: "1", amountCents: 2500, categoryId: "category-1" }),
      transaction({ id: "2", date: "2025-12-10", amountCents: -900, categoryId: "category-2" }),
      transaction({ id: "3", amountCents: -1000 }),
    ];

    await open();

    expect(rows()).toEqual([
      "Sem categoriaR$ 10,00100%Em dezembro: R$ 0,00",
      "LazerR$ 0,000%Em dezembro: R$ 9,00",
      "Mercado+R$ 25,00Em dezembro: R$ 0,00",
    ]);
  });

  it("opens with the eight biggest categories and shows all of them", async () => {
    api.categories = Array.from({ length: 10 }, (_, index) =>
      category({ id: `c-${index}`, name: `Categoria ${index}` }),
    );
    api.transactions = api.categories.map(({ id }, index) =>
      transaction({ id, categoryId: id, amountCents: -(1000 - index) }),
    );
    const user = await open();

    expect(rows()).toHaveLength(8);
    await user.click(categories().getByRole("button", { name: "Mostrar todas (10)" }));
    expect(rows()).toHaveLength(10);
    await user.click(categories().getByRole("button", { name: "Mostrar menos" }));
    expect(rows()).toHaveLength(8);
  });

  it("has no button to show all of eight categories or less", async () => {
    await open();

    expect(categories().queryByRole("button")).not.toBeInTheDocument();
  });

  it("has a bar for each month since the first with something, with the open one marked", async () => {
    api.transactions = [
      transaction({ id: "1", date: "2025-10-10", amountCents: -448620 }),
      transaction({ id: "2", date: "2025-12-10", amountCents: 2500 }),
      transaction({ id: "3", amountCents: -10000 }),
    ];

    await open();

    expect(bars()).toEqual([
      "Outubro de 2025: R$ 4.486,20",
      "Novembro de 2025: R$ 0,00",
      "Dezembro de 2025: +R$ 25,00",
      "Janeiro de 2026: R$ 100,00",
    ]);
    expect(values()).toEqual(["4.486Out", "0Nov", "+25Dez", "100Jan"]);
    expect(history().getByRole("link", { current: true })).toHaveAccessibleName(/^Janeiro/);
  });

  it.each([
    ["among the last twelve", "2025-02", "2026-01"],
    ["before the last twelve", "2025-01", "2025-01"],
    ["to come", "2026-03", "2026-03"],
  ])("ends the history at the right month when the open one is %s", async (_, month, until) => {
    api.transactions = [transaction({ date: `${month}-10` })];

    await open(`/?month=${month}`);

    expect(asked()).toContain(`/api/overview?month=${month}&until=${until}`);
    expect(history().getByRole("link", { current: true })).toBeInTheDocument();
  });

  it("opens the month of a bar in this page, without moving the bars", async () => {
    const user = await open();
    const atFirst = bars();

    await user.click(history().getByRole("link", { name: /^Dezembro de 2025/ }));
    await loaded();

    expect(location()).toBe("/?month=2025-12");
    expect(spent("dezembro")).toHaveTextContent("R$ 200,00");
    expect(bars()).toEqual(atFirst);
    expect(history().getByRole("link", { current: true })).toHaveAccessibleName(/^Dezembro/);

    await user.click(history().getByRole("link", { name: /^Janeiro de 2026/ }));

    expect(location()).toBe("/");
  });

  it("totals each card and account, the cards first", async () => {
    api.transactions = [
      transaction({ id: "1", amountCents: -1000, accountId: "account-1" }),
      transaction({ id: "2", amountCents: -3000, accountId: "account-2" }),
      transaction({ id: "3", amountCents: 500, accountId: "account-2" }),
      transaction({ id: "4", amountCents: -4000, accountId: "account-4" }),
      transaction({ id: "5", amountCents: -9000, date: "2025-12-10", accountId: "account-1" }),
    ];
    api.overview = accountsOverview({
      banks: [
        bank({
          accounts: [
            account(),
            account({ id: "account-2", originalName: "Cartão 0000", type: "credit_card" }),
            account({
              id: "account-4",
              originalName: "Cartão 1111",
              displayName: "Cartão de viagem",
              type: "credit_card",
            }),
          ],
        }),
      ],
    });

    await open();

    expect(accountLines()).toEqual([
      "CartõesR$ 65,00",
      "Cartão de viagemR$ 40,00",
      "Cartão 0000R$ 25,00",
      "ContasR$ 10,00",
      "Conta correnteR$ 10,00",
    ]);
  });

  it("has no group without an account, and shows what gave money back with a plus", async () => {
    api.transactions = [transaction({ amountCents: 2500, accountId: "account-1" })];

    await open();

    expect(accountLines()).toEqual(["Contas+R$ 25,00", "Conta corrente+R$ 25,00"]);
  });

  it.each([
    ["is off", accountsOverview()],
    ["is of a bank that is off", accountsOverview({ banks: [bank({ active: false })] })],
  ])("shows without a link an account that %s", async (_, overview) => {
    api.overview = overview;
    api.transactions = [transaction({ amountCents: -700, accountId: "account-3" })];

    await open();

    expect(accountLines()).toContain("PoupançaR$ 7,00");
    expect(accounts().queryByRole("link")).not.toBeInTheDocument();
  });

  it("still counts an account that is not among the ones loaded", async () => {
    api.transactions = [transaction({ amountCents: -700, accountId: "account-9" })];

    await open();

    expect(accountLines()).toEqual(["ContasR$ 7,00", "Outra contaR$ 7,00"]);
    expect(accounts().queryByRole("link")).not.toBeInTheDocument();
  });

  it("lists the five biggest expenses of the month, as the list of transactions writes them", async () => {
    api.transactions = [
      transaction({ id: "1", description: "Aluguel Exemplo", amountCents: -210000 }),
      transaction({
        id: "2",
        description: "Loja Parcelada",
        amountCents: -9000,
        categoryId: "category-2",
        installment: { number: 2, total: 3 },
      }),
      transaction({ id: "3", description: "Mercado Exemplo", amountCents: -8000 }),
      transaction({ id: "4", description: "Posto Exemplo", amountCents: -7000 }),
      transaction({ id: "5", description: "Padaria Exemplo", amountCents: -6000 }),
      transaction({ id: "6", description: "Banca Exemplo", amountCents: -5000 }),
      transaction({ id: "7", description: "Estorno Exemplo", amountCents: 900000 }),
    ];

    await open();

    expect(expenses()).toEqual([
      "Aluguel ExemploSem categoria−R$ 2.100,00",
      "Loja Parcelada2 de 3Lazer, Cartão 0000−R$ 90,00",
      "Mercado ExemploSem categoria−R$ 80,00",
      "Posto ExemploSem categoria−R$ 70,00",
      "Padaria ExemploSem categoria−R$ 60,00",
    ]);
  });

  it("says that there is no expense in a month with only refunds", async () => {
    api.transactions = [transaction({ amountCents: 900 })];

    await open();

    expect(biggest().getByText("Nenhum gasto em janeiro.")).toBeInTheDocument();
    expect(expenses()).toEqual([]);
  });

  it("changes the page when an expense is corrected in its panel", async () => {
    const user = await open();

    await ignore(user, "Padaria Exemplo");

    await waitFor(() => expect(spent()).toHaveTextContent("R$ 450,00"));
    expect(expenses()).toHaveLength(3);
    expect(biggest().queryByRole("button", { name: "Padaria Exemplo" })).not.toBeInTheDocument();
    expect(location()).toBe("/");
  });

  it("closes the panel when the only transaction of the month stops counting", async () => {
    api.transactions = [transaction()];
    const user = await open();

    await ignore(user, "Mercado Exemplo");

    expect(
      await main().findByRole("heading", { name: "Nenhum lançamento em janeiro de 2026" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["what was spent", () => spent(), "/transactions?month=2026-01", "Lançamentos"],
    [
      "Ver todos",
      () => biggest().getByRole("link", { name: "Ver todos" }),
      "/transactions?month=2026-01&sort=amount&order=desc",
      "Lançamentos",
    ],
    [
      "an account",
      () => accounts().getByRole("link", { name: /^Cartão 0000/ }),
      "/transactions?month=2026-01&account=account-2",
      "Lançamentos",
    ],
    ["what is committed", () => committed(), "/commitments?month=2026-01", "Compromissos"],
    [
      "a category",
      () => categories().getByRole("link", { name: /^Mercado/ }),
      "/transactions?month=2026-01&category=category-1",
      "Lançamentos",
    ],
    [
      "what has no category",
      () => categories().getByRole("link", { name: /^Sem categoria/ }),
      "/transactions?month=2026-01&category=none",
      "Lançamentos",
    ],
    [
      "Categorizar",
      () => main().getByRole("link", { name: "Categorizar" }),
      "/transactions?month=2026-01&category=none",
      "Lançamentos",
    ],
    [
      "Revisar",
      () => main().getByRole("link", { name: "Revisar" }),
      "/transactions?month=2026-01&view=review",
      "Lançamentos",
    ],
  ])("goes from %s to its list", async (_, link, address, title) => {
    const user = await open();

    await user.click(link());

    expect(location()).toBe(address);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
  });

  it("tells what is pending", async () => {
    await open();

    expect(main().getByText("2 lançamentos sem categoria e 1 para revisar")).toBeInTheDocument();
  });

  it("only offers to categorize when there is nothing to review", async () => {
    api.transactions = [transaction()];

    await open();

    expect(main().getByText("1 lançamento sem categoria")).toBeInTheDocument();
    expect(main().getByRole("link", { name: "Categorizar" })).toBeInTheDocument();
    expect(main().queryByRole("link", { name: "Revisar" })).not.toBeInTheDocument();
  });

  it("only offers to review when everything has a category", async () => {
    api.transactions = [
      transaction({ id: "1", categoryId: "category-1" }),
      transaction({ id: "2", needsReview: true }),
    ];

    await open();

    expect(main().getByText("1 lançamento para revisar")).toBeInTheDocument();
    expect(main().queryByRole("link", { name: "Categorizar" })).not.toBeInTheDocument();
  });

  it("says nothing when nothing is pending", async () => {
    api.transactions = [transaction({ categoryId: "category-1" })];

    await open();

    expect(main().queryByText(/sem categoria|para revisar/)).not.toBeInTheDocument();
  });

  it("keeps the totals in a month with nothing, in place of the panels", async () => {
    await open("/?month=2025-10");

    expect(spent("outubro")).toHaveTextContent("R$ 0,00");
    expect(committed("outubro")).toBeInTheDocument();
    expect(
      main().getByRole("heading", { name: "Nenhum lançamento em outubro de 2025" }),
    ).toBeInTheDocument();
    expect(main().queryByRole("region", { name: "Por categoria" })).not.toBeInTheDocument();
    expect(main().queryByRole("region", { name: "Mês a mês" })).not.toBeInTheDocument();
    expect(main().queryByRole("region", { name: "Por conta e cartão" })).not.toBeInTheDocument();
    expect(main().queryByRole("region", { name: "Maiores gastos" })).not.toBeInTheDocument();
    // Although one waits for review, which is of every month.
    expect(main().queryByText(/para revisar/)).not.toBeInTheDocument();
  });

  it("shows the new numbers after a transaction is corrected", async () => {
    const user = await open();
    await user.click(main().getByRole("link", { name: "Categorizar" }));
    await user.click(await screen.findByRole("button", { name: "Padaria Exemplo" }));
    const panel = within(await screen.findByRole("dialog"));
    await user.click(panel.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Lazer" }));
    await user.click(panel.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const sidebar = within(screen.getByRole("navigation", { name: "Menu lateral" }));
    await user.click(sidebar.getByRole("link", { name: "Visão geral" }));
    await loaded();

    await waitFor(() =>
      expect(main().getByText("1 lançamento sem categoria e 1 para revisar")).toBeInTheDocument(),
    );
    expect(rows()[1]).toBe("LazerR$ 150,0030%Em dezembro: R$ 0,00");
  });
});

describe("overview before the first import", () => {
  beforeEach(() => {
    api.transactions = [];
  });

  it("only invites to choose the accounts, even when the rest does not load", async () => {
    api.fail("GET /api/commitments", 400);
    api.fail("GET /api/categories", 400);

    const user = await open();

    expect(
      main().getByRole("heading", { name: "Suas despesas aparecem aqui" }),
    ).toBeInTheDocument();
    expect(main().queryByRole("button", { name: /^Mês: / })).not.toBeInTheDocument();
    expect(main().queryByText(/R\$/)).not.toBeInTheDocument();

    await user.click(main().getByRole("link", { name: "Escolher contas" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Bancos e cartões");
  });

  it("says that the first synchronization is running", async () => {
    api.sync = syncStatus({ state: "running", lastCompletedAt: null });

    await open();

    expect(main().getByText("Elas aparecem quando a sincronização terminar.")).toBeInTheDocument();
    expect(main().queryByRole("link", { name: "Escolher contas" })).not.toBeInTheDocument();
  });
});

describe("overview synchronization", () => {
  it("tells when the last one was and starts another", async () => {
    const user = await open();

    expect(main().getByText(/^Sincronizado hoje/)).toBeInTheDocument();
    await user.click(main().getByRole("button", { name: "Sincronizar" }));

    await waitFor(() => expect(main().getByRole("button", { name: "Sincronizar" })).toBeDisabled());
    expect(main().getByText(/A tela é atualizada no fim\./)).toBeInTheDocument();
  });

  it("tells which bank was not updated", async () => {
    api.overview = accountsOverview({ banks: [bank({ status: "expired" })] });

    await open();

    expect(main().getByText("Não foi possível atualizar: Banco Exemplo")).toBeInTheDocument();
  });

  it("has no button before the accounts are chosen", async () => {
    api.overview = accountsOverview({ firstChoice: true });

    await open();

    expect(main().queryByRole("button", { name: "Sincronizar" })).not.toBeInTheDocument();
  });

  it("shows the new numbers when it ends", async () => {
    api.sync = syncStatus({ state: "running" });
    await open();
    api.transactions = [...api.transactions, transaction({ id: "new", amountCents: -100 })];
    api.sync = syncStatus({ added: 1 });

    await waitFor(() => expect(spent()).toHaveTextContent("R$ 501,00"), { timeout: 5000 });
  }, 10_000);
});

describe("overview on mobile", () => {
  it("opens an expense in a drawer", async () => {
    stubMobileViewport();
    const user = await open();

    await user.click(biggest().getByRole("button", { name: "Padaria Exemplo" }));

    expect(await screen.findByRole("dialog", { name: "Padaria Exemplo" })).toBeInTheDocument();
  });

  it("writes the value of the open month only", async () => {
    stubMobileViewport();

    await open();

    expect(values()).toEqual(["Dez", "500Jan"]);
    expect(bars()).toEqual(["Dezembro de 2025: R$ 200,00", "Janeiro de 2026: R$ 500,00"]);
  });

  it("has the month and the last synchronization under the title", async () => {
    stubMobileViewport();
    const user = await open("/?month=2025-12");

    expect(main().getByText(/^Sincronizado hoje/)).toBeInTheDocument();
    expect(main().getByRole("button", { name: "Sincronizar" })).toHaveTextContent("");
    expect(spent("dezembro")).toHaveTextContent("R$ 200,00");
    await chooseMonth(user, "novembro de 2025");

    expect(location()).toBe("/?month=2025-11");
    expect(
      main().getByRole("heading", { name: "Nenhum lançamento em novembro de 2025" }),
    ).toBeInTheDocument();
  });
});

const everyday = (month = "janeiro") =>
  main().getByRole("link", { name: new RegExp(`^Dia a dia em ${month}`) });
const choose = async (user: UserEvent, option: "Tudo" | "Dia a dia") => {
  await user.click(main().getByRole("button", { name: option }));
  await loaded();
};

describe("everyday spending", () => {
  beforeEach(() => {
    api.categories = [
      ...api.categories,
      category({ id: "home", name: "Moradia", commitment: true }),
    ];
    api.transactions = [
      transaction({ id: "1", amountCents: -10000, categoryId: "category-1" }),
      transaction({ id: "2", amountCents: -200000, categoryId: "home" }),
      transaction({
        id: "3",
        amountCents: -9000,
        accountId: "account-1",
        description: "Loja Parcelada",
        installment: { number: 1, total: 3 },
      }),
      transaction({ id: "4", date: "2025-12-10", amountCents: -4000, categoryId: "category-1" }),
      transaction({ id: "5", date: "2025-12-11", amountCents: -200000, categoryId: "home" }),
    ];
  });

  it("has its total beside what was spent, whatever is shown", async () => {
    await open();

    expect(spent()).toHaveTextContent("R$ 2.190,00");
    expect(everyday()).toHaveTextContent("R$ 100,00");
    expect(everyday()).toHaveTextContent("Dezembro fechou em R$ 40,00.");
    expect(rows()).toHaveLength(3);
  });

  it("opens with everything, and shows only the everyday spending when chosen", async () => {
    const user = await open();
    expect(main().getByRole("button", { name: "Tudo" })).toHaveAttribute("aria-pressed", "true");

    await choose(user, "Dia a dia");

    expect(location()).toBe("/?type=everyday");
    expect(asked()).toContain("/api/overview?month=2026-01&until=2026-01&type=everyday");
    expect(spent()).toHaveTextContent("R$ 2.190,00");
    expect(rows()).toEqual(["MercadoR$ 100,00100%Em dezembro: R$ 40,00"]);
    expect(bars()).toEqual(["Dezembro de 2025: R$ 40,00", "Janeiro de 2026: R$ 100,00"]);
    expect(accountLines()).toEqual(["CartõesR$ 100,00", "Cartão 0000R$ 100,00"]);
    expect(expenses()).toHaveLength(1);

    await choose(user, "Tudo");

    expect(location()).toBe("/");
    expect(rows()).toHaveLength(3);
  });

  it("keeps the choice when the month changes, from the picker or a bar", async () => {
    const user = await open("/?type=everyday");

    await user.click(history().getByRole("link", { name: /^Dezembro de 2025/ }));
    await loaded();
    expect(location()).toBe("/?month=2025-12&type=everyday");

    await chooseMonth(user, "novembro de 2025");
    expect(location()).toBe("/?month=2025-11&type=everyday");
  });

  it.each([
    ["the everyday total, from any choice", "/", () => everyday(), "?month=2026-01&type=everyday"],
    ["what was spent, which is of everything", "/?type=everyday", () => spent(), "?month=2026-01"],
    [
      "a category",
      "/?type=everyday",
      () => categories().getByRole("link", { name: /^Mercado/ }),
      "?month=2026-01&category=category-1&type=everyday",
    ],
    [
      "an account",
      "/?type=everyday",
      () => accounts().getByRole("link", { name: /^Cartão 0000/ }),
      "?month=2026-01&account=account-2&type=everyday",
    ],
    [
      "Ver todos",
      "/?type=everyday",
      () => biggest().getByRole("link", { name: "Ver todos" }),
      "?month=2026-01&sort=amount&order=desc&type=everyday",
    ],
  ])("goes from %s to the list that adds up to it", async (_, from, link, search) => {
    const user = await open(from);

    await user.click(link());

    const { search: found } = router.state.location;
    expect(Object.fromEntries(new URLSearchParams(found))).toEqual(
      Object.fromEntries(new URLSearchParams(search)),
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Lançamentos");
  });

  it("says so in place of the panels when the whole month is commitments", async () => {
    api.transactions = [transaction({ amountCents: -200000, categoryId: "home" })];
    const user = await open();

    await choose(user, "Dia a dia");

    expect(
      main().getByRole("heading", { name: "Nada do dia a dia em janeiro de 2026" }),
    ).toBeInTheDocument();
    expect(everyday()).toHaveTextContent("R$ 0,00");
    expect(main().queryByRole("region", { name: "Por categoria" })).not.toBeInTheDocument();
    expect(main().getByRole("button", { name: "Tudo" })).toBeInTheDocument();
  });

  it("has no choice in a month with nothing", async () => {
    await open("/?month=2025-10");

    expect(everyday("outubro")).toHaveTextContent("R$ 0,00");
    expect(main().queryByRole("button", { name: "Dia a dia" })).not.toBeInTheDocument();
  });

  it("follows the mark of a category as soon as it is saved", async () => {
    const user = await open();
    const sidebar = () => within(screen.getByRole("navigation", { name: "Menu lateral" }));
    await user.click(sidebar().getByRole("link", { name: "Categorias e regras" }));
    await user.click(await screen.findByRole("button", { name: "Mercado" }));
    await user.click(await screen.findByRole("switch", { name: "É compromisso" }));
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(sidebar().getByRole("link", { name: "Visão geral" }));

    await waitFor(() => expect(everyday()).toHaveTextContent("R$ 0,00"));
  });
});
