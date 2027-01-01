import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addMonths } from "@/global/lib/dates";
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
const categories = () => within(main().getByRole("region", { name: /^Por categoria/ }));
const rows = () =>
  categories()
    .getAllByRole("listitem")
    .map((item) => item.textContent?.replace(/\s/g, " "));
const asked = () => api.requests.map(({ path }) => path);
const history = () => within(main().getByRole("region", { name: /^Mês a mês/ }));
const bars = () =>
  history()
    .getAllByRole("link")
    .map((link) => link.getAttribute("aria-label")?.replace(/\s/g, " "));
const values = () =>
  history()
    .getAllByRole("link")
    .map((link) => link.textContent);

const accounts = () => within(main().getByRole("region", { name: /^Contas e cartões/ }));
const accountLines = () =>
  accounts()
    .queryAllByRole("listitem")
    .map((item) => item.textContent?.replace(/\s/g, " "));
const accountsSum = () =>
  accounts()
    .getByRole("heading", { level: 2 })
    .nextElementSibling?.textContent?.replace(/\s/g, " ");
const lineOfHistory = () =>
  history().getByRole("heading", { level: 2 }).nextElementSibling?.textContent?.replace(/\s/g, " ");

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

      expect(await categories().findByRole("button", { name: /^Mercado/ })).toBeInTheDocument();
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
    await user.click(categories().getByRole("button", { name: "Ver todas (10)" }));
    expect(rows()).toHaveLength(10);
    await user.click(categories().getByRole("button", { name: "Mostrar menos" }));
    expect(rows()).toHaveLength(8);
  });

  it("has no button to show all of eight categories or less", async () => {
    await open();

    expect(categories().queryByRole("button", { name: /^(Ver|Mostrar)/ })).not.toBeInTheDocument();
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

  function cardsAndAccounts() {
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
            account({ id: "account-5", originalName: "Poupança parada", type: "savings" }),
          ],
        }),
      ],
    });
  }

  it("lists every account that is on from the biggest, with its share of their sum", async () => {
    cardsAndAccounts();

    await open();

    expect(accountsSum()).toBe("R$ 75,00");
    expect(accountLines()).toEqual([
      "Cartão de viagemR$ 40,0053%",
      "Cartão 0000R$ 25,0033%",
      "Conta correnteR$ 10,0013%",
      "Poupança paradaR$ 0,000%",
    ]);
  });

  it("shows only the accounts or only the cards, with their own sum, also in another month", async () => {
    cardsAndAccounts();
    const user = await open();

    await user.click(accounts().getByRole("button", { name: "Cartões" }));

    expect(accountsSum()).toBe("R$ 65,00");
    expect(accountLines()).toEqual(["Cartão de viagemR$ 40,0062%", "Cartão 0000R$ 25,0038%"]);

    await user.click(accounts().getByRole("button", { name: "Contas" }));

    expect(accountsSum()).toBe("R$ 10,00");
    expect(accountLines()).toEqual(["Conta correnteR$ 10,00100%", "Poupança paradaR$ 0,000%"]);

    await user.click(history().getByRole("link", { name: /^Dezembro de 2025/ }));
    await loaded();

    expect(accounts().getByRole("button", { name: "Contas" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(accountLines()).toEqual(["Conta correnteR$ 90,00100%", "Poupança paradaR$ 0,000%"]);
  });

  it("says when there is no account of the chosen kind", async () => {
    api.overview = accountsOverview({ banks: [bank({ accounts: [account()] })] });
    api.transactions = [transaction({ accountId: "account-1" })];
    const user = await open();

    await user.click(accounts().getByRole("button", { name: "Cartões" }));

    expect(accounts().getByText("Nenhum cartão em janeiro.")).toBeInTheDocument();
    expect(accountsSum()).toBe("R$ 0,00");
  });

  it("shows what gave money back with a plus and no share", async () => {
    api.overview = accountsOverview({ banks: [bank({ accounts: [account()] })] });
    api.transactions = [transaction({ amountCents: 2500, accountId: "account-1" })];

    await open();

    expect(accountLines()).toEqual(["Conta corrente+R$ 25,00"]);
    expect(accountsSum()).toBe("+R$ 25,00");
  });

  it.each([
    ["is off", accountsOverview()],
    ["is of a bank that is off", accountsOverview({ banks: [bank({ active: false })] })],
  ])("opens nothing from an account that %s", async (_, overview) => {
    api.overview = overview;
    api.transactions = [transaction({ amountCents: -700, accountId: "account-3" })];

    await open();

    expect(accountLines()).toContain("PoupançaR$ 7,00100%");
    expect(accounts().queryByRole("button", { name: /^Poupança/ })).not.toBeInTheDocument();
  });

  it("has no row for an account that is off and has nothing in the month", async () => {
    await open();

    expect(accountLines().join()).not.toContain("Poupança");
  });

  it("still counts an account that is not among the ones loaded", async () => {
    api.transactions = [transaction({ amountCents: -700, accountId: "account-9" })];

    await open();

    expect(accountLines()).toContain("Outra contaR$ 7,00100%");
    expect(accounts().queryByRole("button", { name: /^Outra conta/ })).not.toBeInTheDocument();
  });

  it.each([
    ["what was spent", () => spent(), "/transactions?month=2026-01", "Lançamentos"],
    ["what is committed", () => committed(), "/commitments?month=2026-01", "Compromissos"],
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

  it("tells what is pending, and lists all of it in one place", async () => {
    const user = await open();

    expect(main().getByText("3 lançamentos para revisar")).toBeInTheDocument();
    expect(
      main().getByText("2 sem categoria e 1 que não aparece mais no banco."),
    ).toBeInTheDocument();

    await user.click(main().getByRole("link", { name: "Revisar" }));

    expect(await main().findByRole("tab", { name: "A revisar 3" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("has the same notice when only something has no category", async () => {
    api.transactions = [transaction()];

    await open();

    expect(main().getByText("1 lançamento para revisar")).toBeInTheDocument();
    expect(main().getByText("Sem categoria.")).toBeInTheDocument();
    expect(main().getByRole("link", { name: "Revisar" })).toBeInTheDocument();
  });

  it("tells that something vanished when everything has a category", async () => {
    api.transactions = [
      transaction({ id: "1", categoryId: "category-1" }),
      transaction({ id: "2", needsReview: true }),
    ];

    await open();

    expect(main().getByText("1 lançamento para revisar")).toBeInTheDocument();
    expect(main().getByText("Não aparece mais no banco.")).toBeInTheDocument();
  });

  it("says nothing when nothing is pending", async () => {
    api.transactions = [transaction({ categoryId: "category-1" })];

    await open();

    expect(main().queryByText(/para revisar/)).not.toBeInTheDocument();
  });

  it("keeps the totals and the history in a month with nothing, in place of the rest", async () => {
    await open("/?month=2025-10");

    expect(spent("outubro")).toHaveTextContent("R$ 0,00");
    expect(committed("outubro")).toBeInTheDocument();
    expect(
      main().getByRole("heading", { name: "Nenhum lançamento em outubro de 2025" }),
    ).toBeInTheDocument();
    expect(main().queryByRole("region", { name: "Por categoria" })).not.toBeInTheDocument();
    expect(main().queryByRole("region", { name: "Contas e cartões" })).not.toBeInTheDocument();
    expect(history().getByRole("link", { current: true })).toHaveAccessibleName(/^Outubro/);
    expect(lineOfHistory()).toBe("Em outubro: R$ 0,00.");
    // Although one waits for review, which is of every month.
    expect(main().queryByText(/para revisar/)).not.toBeInTheDocument();
  });

  it.each([
    ["/", "Em janeiro: R$ 500,00. Dezembro fechou em R$ 200,00."],
    ["/?month=2025-12", "Em dezembro: R$ 200,00."],
    ["/?month=2026-02", "Em fevereiro: R$ 0,00."],
  ])("tells the open month above the history, at %s", async (address, line) => {
    await open(address);

    expect(lineOfHistory()).toBe(line);
  });

  it("tells how much more was spent than in the month before, above the history", async () => {
    api.transactions = [
      transaction({ id: "1", date: "2025-12-10", amountCents: -30000 }),
      transaction({ id: "2", date: "2025-11-10", amountCents: -35000 }),
    ];

    await open("/?month=2025-12");

    expect(lineOfHistory()).toBe("Em dezembro: R$ 300,00, R$ 50,00 a menos que em novembro.");
  });

  it("shows the new numbers after a transaction is corrected", async () => {
    const user = await open();
    await user.click(main().getByRole("link", { name: "Revisar" }));
    await user.click(await screen.findByRole("button", { name: "Padaria Exemplo" }));
    const panel = within(await screen.findByRole("dialog"));
    await user.click(panel.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Lazer" }));
    await user.click(panel.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const sidebar = within(screen.getByRole("navigation", { name: "Menu lateral" }));
    await user.click(sidebar.getByRole("link", { name: "Visão geral" }));
    await loaded();

    await waitFor(() => expect(main().getByText("2 lançamentos para revisar")).toBeInTheDocument());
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
    expect(filter().getByRole("button", { name: "Tudo" })).toBeInTheDocument();
    expect(main().getByRole("button", { name: "Sincronizar" })).toHaveTextContent("");
    expect(spent("dezembro")).toHaveTextContent("R$ 200,00");
    await chooseMonth(user, "novembro de 2025");

    expect(location()).toBe("/?month=2025-11");
    expect(
      main().getByRole("heading", { name: "Nenhum lançamento em novembro de 2025" }),
    ).toBeInTheDocument();
  });
});

const filtered = (title: string, month = "janeiro") =>
  main().getByRole("link", { name: new RegExp(`^${title} em ${month}`) });
const filter = () => within(main().getByRole("group", { name: "O que mostrar" }));
const choose = async (user: UserEvent, option: "Tudo" | "Fixos" | "Variáveis") => {
  await user.click(filter().getByRole("button", { name: option }));
  await loaded();
};

describe("fixed and variable spending", () => {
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
    api.overview = accountsOverview({ banks: [bank({ accounts: [account()] })] });
  });

  it("splits what was spent in the card of everything, which opens with it", async () => {
    await open();

    expect(filter().getByRole("button", { name: "Tudo" })).toHaveAttribute("aria-pressed", "true");
    expect(spent()).toHaveTextContent("R$ 2.190,00");
    expect(spent()).toHaveTextContent("Fixos R$ 2.090,00 · Variáveis R$ 100,00");
    expect(rows()).toHaveLength(3);
  });

  it.each([
    {
      option: "Fixos" as const,
      type: "commitments",
      title: "Gastos fixos",
      only: "só fixos",
      total: "R$ 2.090,00",
      comparison: "Dezembro fechou em R$ 2.000,00.",
      categories: ["MoradiaR$ 2.000,0096%Em dezembro: R$ 2.000,00", expect.any(String)],
      bars: ["Dezembro de 2025: R$ 2.000,00", "Janeiro de 2026: R$ 2.090,00"],
    },
    {
      option: "Variáveis" as const,
      type: "everyday",
      title: "Gastos variáveis",
      only: "só variáveis",
      total: "R$ 100,00",
      comparison: "Dezembro fechou em R$ 40,00.",
      categories: ["MercadoR$ 100,00100%Em dezembro: R$ 40,00"],
      bars: ["Dezembro de 2025: R$ 40,00", "Janeiro de 2026: R$ 100,00"],
    },
  ])("shows only one side when $option is chosen", async (expected) => {
    const user = await open();

    await choose(user, expected.option);

    expect(location()).toBe(`/?type=${expected.type}`);
    expect(asked()).toContain(`/api/overview?month=2026-01&until=2026-01&type=${expected.type}`);
    const card = filtered(expected.title);
    expect(card).toHaveTextContent(expected.total);
    expect(card).toHaveTextContent(expected.comparison);
    expect(card).toHaveTextContent("De R$ 2.190,00 gastos no mês.");
    expect(committed()).toHaveTextContent("R$ 2.189,90");
    expect(rows()).toEqual(expected.categories);
    expect(bars()).toEqual(expected.bars);
    for (const title of ["Contas e cartões", "Por categoria", "Mês a mês"]) {
      expect(
        main().getByRole("heading", { name: `${title} · ${expected.only}` }),
      ).toBeInTheDocument();
    }

    await choose(user, "Tudo");

    expect(location()).toBe("/");
    expect(rows()).toHaveLength(3);
    expect(main().getByRole("heading", { name: "Por categoria" })).toBeInTheDocument();
  });

  it("keeps the choice when the month changes, from the picker or a bar", async () => {
    const user = await open("/?type=commitments");

    await user.click(history().getByRole("link", { name: /^Dezembro de 2025/ }));
    await loaded();
    expect(location()).toBe("/?month=2025-12&type=commitments");

    await chooseMonth(user, "novembro de 2025");
    expect(location()).toBe("/?month=2025-11&type=commitments");
  });

  it.each([
    ["Gastos fixos", "commitments"],
    ["Gastos variáveis", "everyday"],
  ])("goes from %s to the list that adds up to it", async (title, type) => {
    const user = await open(`/?type=${type}`);

    await user.click(filtered(title));

    const { search: found } = router.state.location;
    expect(Object.fromEntries(new URLSearchParams(found))).toEqual({ month: "2026-01", type });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Lançamentos");
  });

  it.each([
    ["Fixos" as const, "Nenhum gasto fixo em janeiro de 2026", undefined],
    ["Variáveis" as const, "Nenhum gasto variável em janeiro de 2026", "home"],
  ])(
    "says so, and keeps the history, when the month has none of %s",
    async (option, heading, categoryId) => {
      api.transactions = [
        transaction({ amountCents: -200000, categoryId: categoryId ?? "category-1" }),
      ];
      const user = await open();

      await choose(user, option);

      expect(main().getByRole("heading", { name: heading })).toBeInTheDocument();
      expect(main().queryByRole("region", { name: /^Por categoria/ })).not.toBeInTheDocument();
      expect(main().queryByRole("region", { name: /^Contas e cartões/ })).not.toBeInTheDocument();
      expect(history().getByRole("link", { current: true })).toBeInTheDocument();
    },
  );

  it("has the choice in a month with nothing", async () => {
    await open("/?month=2025-10");

    expect(filter().getByRole("button", { name: "Variáveis" })).toBeInTheDocument();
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

    await waitFor(() => expect(spent()).toHaveTextContent("Variáveis R$ 0,00"));
  });
});

const chart = async (user: UserEvent, view: "Gastos" | "Compromissos") => {
  await user.click(history().getByRole("button", { name: view }));
  await loaded();
};
const committedBars = () => bars().map((label) => label?.replace(/, sendo .*/, ""));

describe("commitments month by month", () => {
  beforeEach(() => {
    api.commitments = [
      commitment({ amountCents: 20000, startMonth: "2025-12" }),
      commitment({ id: "2", amountCents: 10000, startMonth: "2025-12", endMonth: "2026-02" }),
    ];
    api.installments = [installment({ amountCents: -5000 })];
  });

  it("looks ahead from the month before the current one, without asking before", async () => {
    const user = await open();
    expect(asked().filter((path) => path.startsWith("/api/commitments/months"))).toEqual([]);

    await chart(user, "Compromissos");

    expect(asked()).toContain("/api/commitments/months?from=2025-11&until=2026-11");
    expect(committedBars()).toHaveLength(12);
    expect(committedBars().slice(0, 4)).toEqual([
      "Dezembro de 2025: R$ 300,00",
      "Janeiro de 2026: R$ 350,00",
      "Fevereiro de 2026: R$ 300,00",
      "Março de 2026: R$ 200,00",
    ]);
    expect(bars()[1]).toBe(
      "Janeiro de 2026: R$ 350,00, sendo R$ 50,00 em parcelas e R$ 300,00 em contas fixas e assinaturas",
    );
    expect(lineOfHistory()).toBe("Em janeiro: R$ 350,00, R$ 50,00 a mais que em dezembro.");
    expect(history().getByText("Parcelas")).toBeInTheDocument();
    expect(history().getByText("Contas fixas e assinaturas")).toBeInTheDocument();
  });

  it("opens the month of a bar, and stays with the chart in one with nothing spent", async () => {
    const user = await open("/?type=everyday");
    await chart(user, "Compromissos");

    await user.click(history().getByRole("link", { name: /^Março de 2026/ }));
    await loaded();

    expect(location()).toBe("/?month=2026-03&type=everyday");
    expect(
      main().getByRole("heading", { name: "Nenhum lançamento em março de 2026" }),
    ).toBeInTheDocument();
    expect(history().getByRole("button", { name: "Compromissos" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(main().getByRole("heading", { name: "Mês a mês" })).toBeInTheDocument();
    expect(committedBars()[0]).toBe("Dezembro de 2025: R$ 300,00");
    expect(history().getByRole("link", { current: true })).toHaveAccessibleName(/^Março/);
    expect(lineOfHistory()).toBe("Em março: R$ 200,00, R$ 100,00 a menos que em fevereiro.");
  });

  it.each([
    ["long past", "2025-03", "2025-02"],
    ["far ahead", "2027-06", "2027-05"],
  ])("starts before an open month that is %s", async (_, month, first) => {
    const user = await open(`/?month=${month}`);

    await chart(user, "Compromissos");

    expect(history().getByRole("link", { current: true })).toBeInTheDocument();
    expect(asked().find((path) => path.includes("/months"))).toContain(
      `until=${addMonths(first, 11)}`,
    );
  });

  it("does not go before the first month, and compares nothing with what is before", async () => {
    api.importStart = "2026-01";
    const user = await open();

    await chart(user, "Compromissos");

    expect(asked()).toContain("/api/commitments/months?from=2026-01&until=2026-12");
    expect(committedBars()[0]).toBe("Janeiro de 2026: R$ 350,00");
    expect(lineOfHistory()).toBe("Em janeiro: R$ 350,00.");
  });

  it("has the open month even when it is before the first one", async () => {
    api.importStart = "2026-01";
    const user = await open("/?month=2025-12");

    await chart(user, "Compromissos");

    expect(committedBars()).toHaveLength(12);
    expect(committedBars().slice(0, 2)).toEqual([
      "Dezembro de 2025: R$ 300,00",
      "Janeiro de 2026: R$ 350,00",
    ]);
    expect(lineOfHistory()).toBe("Em dezembro: R$ 300,00.");
  });

  it.each([
    ["after", "2026-11", "Próximo mês", "from=2026-10&until=2027-10"],
    ["before", "2025-12", "Mês anterior", "from=2025-09&until=2026-09"],
  ])("keeps the bars as they were while the months %s them load", async (_, month, arrow, asks) => {
    const user = await open(`/?month=${month}`);
    await chart(user, "Compromissos");
    const drawn = bars();
    api.respond("GET /api/commitments/months", () => new Promise<Response>(() => {}));

    await user.click(main().getByRole("button", { name: arrow }));
    await waitFor(() => expect(asked()).toContain(`/api/commitments/months?${asks}`));

    expect(bars()).toEqual(drawn);
    expect(lineOfHistory()).toBe("Carregando…");
  });

  it("offers to try again when the months do not load", async () => {
    api.fail("GET /api/commitments/months", 400);
    const user = await open();

    await user.click(history().getByRole("button", { name: "Compromissos" }));
    const retry = await history().findByRole("button", { name: "Tentar de novo" });
    api.responses.clear();
    await user.click(retry);

    expect(await history().findByRole("link", { name: /^Janeiro de 2026/ })).toBeInTheDocument();
  });

  it("goes back to what was spent", async () => {
    const user = await open();
    await chart(user, "Compromissos");

    await chart(user, "Gastos");

    expect(bars()).toEqual(["Dezembro de 2025: R$ 200,00", "Janeiro de 2026: R$ 500,00"]);
    expect(history().queryByText("Parcelas")).not.toBeInTheDocument();
  });
});

describe("overview from the first month", () => {
  beforeEach(() => {
    api.importStart = "2025-12";
    api.transactions = [
      transaction({ id: "1", amountCents: -30000, categoryId: "category-1" }),
      transaction({ id: "2", date: "2025-12-10", amountCents: -4000, categoryId: "category-1" }),
    ];
  });

  it("compares nothing with the month before the first one", async () => {
    await open("/?month=2025-12");

    expect(spent("dezembro")).not.toHaveTextContent(/fechou|que em|Igual/);
    expect(lineOfHistory()).toBe("Em dezembro: R$ 40,00.");
    expect(rows()).toEqual(["MercadoR$ 40,00100%"]);
    expect(categories().queryByText("Novembro")).not.toBeInTheDocument();
  });

  it("compares from the second month on", async () => {
    await open();

    expect(spent()).toHaveTextContent("Dezembro fechou em R$ 40,00.");
    expect(rows()[0]).toContain("Em dezembro: R$ 40,00");
  });

  it("shows no month before the first one but the open one", async () => {
    await open("/?month=2025-10");

    expect(bars()).toEqual([
      "Outubro de 2025: R$ 0,00",
      "Dezembro de 2025: R$ 40,00",
      "Janeiro de 2026: R$ 300,00",
    ]);
  });
});
