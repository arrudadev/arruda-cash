import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "@/routes";
import { category } from "../../../../test/web/categories-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderRouter } from "../../../../test/web/render-app";
import { transaction, transactions } from "../../../../test/web/transactions-fixtures";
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
    transaction({
      id: "2",
      amountCents: -5000,
      categoryId: "category-1",
      accountId: "account-1",
      description: "Feira Exemplo",
    }),
    transaction({
      id: "3",
      amountCents: -10000,
      categoryId: "category-2",
      description: "Cinema Exemplo",
    }),
    transaction({ id: "4", amountCents: -2000, description: "Padaria Exemplo" }),
    transaction({ id: "5", date: "2025-12-10", amountCents: -20000, categoryId: "category-1" }),
    transaction({
      id: "6",
      amountCents: -999,
      needsReview: true,
      description: "Sumido Exemplo",
    }),
    transaction({
      id: "7",
      amountCents: -888,
      ignoredReason: "passed_on",
      description: "Repassado Exemplo",
    }),
  ];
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

const location = () => router.state.location.pathname + router.state.location.search;
// What is behind an open panel is hidden from the queries by role.
const region = (name: string) =>
  within(screen.getByRole("region", { name: new RegExp(`^${name}`), hidden: true }) as HTMLElement);
const categoryRow = (name: string) =>
  region("Por categoria").getByRole("button", { name: new RegExp(`^${name}`), hidden: true });
const accountRow = (name: string) =>
  region("Contas e cartões").getByRole("button", { name: new RegExp(`^${name}`), hidden: true });
const spoken = (element: Element) => element.textContent?.replace(/\s/g, " ");

async function panelNamed(name: string) {
  const dialog = await screen.findByRole("dialog", { name });
  await loaded();
  return within(dialog);
}

async function openCategory(user: UserEvent, name: string) {
  await user.click(categoryRow(name));
  return panelNamed(name);
}

type Panel = Awaited<ReturnType<typeof panelNamed>>;

const listed = (panel: Panel) =>
  panel.queryAllByRole("listitem").map((item) => spoken(item) as string);
const totalOf = (name: string) =>
  spoken(
    document.getElementById(
      screen.getByRole("dialog", { name }).getAttribute("aria-describedby") as string,
    ) as HTMLElement,
  );
const searches = () =>
  api.requests.filter(({ path }) => path === "/api/transactions/search").map(({ body }) => body);

async function recategorize(user: UserEvent, panel: Panel, description: string, to: string) {
  await user.click(panel.getByRole("button", { name: description }));
  const transactionPanel = within(await screen.findByRole("dialog", { name: description }));
  await user.click(transactionPanel.getByRole("combobox", { name: "Categoria" }));
  await user.click(await screen.findByRole("option", { name: to }));
  await user.click(transactionPanel.getByRole("button", { name: "Salvar" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: description })).not.toBeInTheDocument(),
  );
}

describe("overview panel", () => {
  it("opens over the page with the total and the transactions of a category", async () => {
    const user = await open();

    const panel = await openCategory(user, "Mercado");

    expect(location()).toBe("/");
    expect(totalOf("Mercado")).toBe("R$ 350,00Gastos em janeiro");
    expect(listed(panel)).toEqual([
      "Mercado Exemplo15/01, Mercado, Cartão 0000−R$ 300,00",
      "Feira Exemplo15/01, Mercado, Conta corrente−R$ 50,00",
    ]);
    expect(searches()).toEqual([
      { view: "all", month: "2026-01", category: "category-1", page: 1, pageSize: 100 },
    ]);
  });

  it("leaves out what waits for review and what is ignored, and says so of the first", async () => {
    const user = await open();

    const panel = await openCategory(user, "Sem categoria");

    expect(totalOf("Sem categoria")).toBe("R$ 20,00Gastos em janeiro");
    expect(listed(panel)).toEqual(["Padaria Exemplo15/01, Sem categoria−R$ 20,00"]);
    expect(
      panel.getByText("1 lançamento não aparece mais no banco e fica fora da soma e desta lista."),
    ).toBeInTheDocument();
    expect(searches()).toMatchObject([{ category: "none" }]);
  });

  it("says that nothing counts where only the month before had something", async () => {
    api.transactions = [
      transaction({ id: "1", categoryId: "category-2" }),
      transaction({ id: "2", date: "2025-12-10", categoryId: "category-1" }),
      transaction({ id: "3", categoryId: "category-1", needsReview: true }),
      transaction({ id: "4", categoryId: "category-1", needsReview: true }),
    ];
    const user = await open();

    const panel = await openCategory(user, "Mercado");

    expect(totalOf("Mercado")).toBe("R$ 0,00Gastos em janeiro");
    expect(listed(panel)).toEqual([]);
    expect(panel.getByText("Nada entra nesta soma em janeiro.")).toBeInTheDocument();
    expect(
      panel.getByText(
        "2 lançamentos não aparecem mais no banco e ficam fora da soma e desta lista.",
      ),
    ).toBeInTheDocument();
  });

  it("opens an account", async () => {
    const user = await open();

    await user.click(accountRow("Conta corrente"));
    const panel = await panelNamed("Conta corrente");

    expect(totalOf("Conta corrente")).toBe("R$ 50,00Gastos em janeiro");
    expect(listed(panel)).toEqual(["Feira Exemplo15/01, Mercado, Conta corrente−R$ 50,00"]);
    expect(searches()).toMatchObject([{ accountId: "account-1" }]);
  });

  it("lists only the everyday spending when that is what is shown", async () => {
    api.transactions = [
      transaction({ id: "1", amountCents: -3000 }),
      transaction({
        id: "2",
        amountCents: -9000,
        description: "Loja Parcelada",
        installment: { number: 1, total: 3 },
      }),
    ];
    const user = await open("/?type=everyday");

    await user.click(accountRow("Cartão 0000"));
    const panel = await panelNamed("Cartão 0000");

    expect(totalOf("Cartão 0000")).toBe("R$ 30,00Gastos variáveis em janeiro");
    expect(listed(panel)).toEqual(["Mercado Exemplo15/01, Sem categoria−R$ 30,00"]);
    expect(searches()).toMatchObject([{ type: "everyday", accountId: "account-2" }]);
  });

  it("lists only the fixed spending when that is what is shown", async () => {
    api.transactions = [
      transaction({ id: "1", amountCents: -3000 }),
      transaction({
        id: "2",
        amountCents: -9000,
        description: "Loja Parcelada",
        installment: { number: 1, total: 3 },
      }),
    ];
    const user = await open("/?type=commitments");

    await user.click(accountRow("Cartão 0000"));
    const panel = await panelNamed("Cartão 0000");

    expect(totalOf("Cartão 0000")).toBe("R$ 90,00Gastos fixos em janeiro");
    expect(listed(panel)).toHaveLength(1);
    expect(searches()).toMatchObject([{ type: "commitments" }]);
  });

  it("opens an account with nothing in the month", async () => {
    api.transactions = [transaction({ id: "1" })];
    const user = await open();

    await user.click(accountRow("Conta corrente"));
    const panel = await panelNamed("Conta corrente");

    expect(totalOf("Conta corrente")).toBe("R$ 0,00Gastos em janeiro");
    expect(panel.getByText("Nada entra nesta soma em janeiro.")).toBeInTheDocument();
  });

  it.each([
    [
      "a category",
      "/",
      () => categoryRow("Mercado"),
      "Mercado",
      "?month=2026-01&category=category-1",
    ],
    [
      "what has no category",
      "/",
      () => categoryRow("Sem categoria"),
      "Sem categoria",
      "?month=2026-01&category=none",
    ],
    [
      "an account in the everyday spending",
      "/?type=everyday",
      () => accountRow("Cartão 0000"),
      "Cartão 0000",
      "?month=2026-01&account=account-2&type=everyday",
    ],
  ])("leads from %s to the same list in Lançamentos", async (_, from, row, name, filters) => {
    const user = await open(from);
    await user.click(row());
    const panel = await panelNamed(name);

    await user.click(panel.getByRole("link", { name: "Ver em Lançamentos" }));

    const { pathname, search: found } = router.state.location;
    expect(pathname).toBe("/transactions");
    expect(Object.fromEntries(new URLSearchParams(found))).toEqual(
      Object.fromEntries(new URLSearchParams(filters)),
    );
  });

  it("gives the focus back to the row when it closes", async () => {
    const user = await open();
    const panel = await openCategory(user, "Mercado");

    await user.click(panel.getAllByRole("button", { name: "Fechar" })[1] as HTMLElement);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(categoryRow("Mercado")).toHaveFocus());
    expect(location()).toBe("/");
  });

  it("gives the focus back to the transaction when its panel is cancelled", async () => {
    const user = await open();
    const panel = await openCategory(user, "Mercado");
    await user.click(panel.getByRole("button", { name: "Feira Exemplo" }));
    const over = within(await screen.findByRole("dialog", { name: "Feira Exemplo" }));

    await user.click(over.getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(panel.getByRole("button", { name: "Feira Exemplo" })).toHaveFocus());
  });

  it("is up to date after a transaction is corrected over it", async () => {
    const user = await open();
    const panel = await openCategory(user, "Mercado");

    await recategorize(user, panel, "Feira Exemplo", "Lazer");

    await waitFor(() => expect(totalOf("Mercado")).toBe("R$ 300,00Gastos em janeiro"));
    expect(listed(panel)).toEqual(["Mercado Exemplo15/01, Mercado, Cartão 0000−R$ 300,00"]);
    expect(screen.getByRole("dialog", { name: "Mercado" })).toContainElement(
      document.activeElement as HTMLElement,
    );
    expect(spoken(categoryRow("Lazer"))).toContain("R$ 150,00");
  });

  it("gives the focus to the row that took the place of the one that left", async () => {
    api.transactions = ["Primeira", "Segunda", "Terceira"].map((description, index) =>
      transaction({ id: `${index}`, description, categoryId: "category-1" }),
    );
    const user = await open();
    const panel = await openCategory(user, "Mercado");

    await recategorize(user, panel, "Segunda", "Lazer");

    await waitFor(() => expect(panel.getByRole("button", { name: "Terceira" })).toHaveFocus());

    await recategorize(user, panel, "Terceira", "Lazer");

    await waitFor(() => expect(panel.getByRole("button", { name: "Primeira" })).toHaveFocus());
  });

  it("stays, empty, when its last transaction goes away, and the row with it", async () => {
    api.transactions = [transaction({ description: "Padaria Exemplo", amountCents: -2000 })];
    const user = await open();
    const panel = await openCategory(user, "Sem categoria");

    await recategorize(user, panel, "Padaria Exemplo", "Lazer");

    await waitFor(() => expect(totalOf("Sem categoria")).toBe("R$ 0,00Gastos em janeiro"));
    expect(panel.getByText("Nada entra nesta soma em janeiro.")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Sem categoria" })).toContainElement(
      document.activeElement as HTMLElement,
    );

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    expect(screen.getByRole("main")).toContainElement(document.activeElement as HTMLElement);
  });

  it("stays when nothing of the month counts anymore", async () => {
    api.transactions = [transaction()];
    const user = await open();
    const panel = await openCategory(user, "Sem categoria");
    await user.click(panel.getByRole("button", { name: "Mercado Exemplo" }));
    const over = within(await screen.findByRole("dialog", { name: "Mercado Exemplo" }));
    await user.click(over.getByRole("switch", { name: "Contar nos totais" }));
    await user.click(over.getByRole("combobox", { name: "Motivo" }));
    await user.click(await screen.findByRole("option", { name: "Repasse" }));

    await user.click(over.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(listed(panel)).toEqual([]));
    await waitFor(() => expect(totalOf("Sem categoria")).toBe("R$ 0,00Gastos em janeiro"));
    expect(
      screen.getByRole("heading", { name: "Nenhum lançamento em janeiro de 2026", hidden: true }),
    ).toBeInTheDocument();
  });

  it("asks for more when there are more than one page takes", async () => {
    api.transactions = transactions(130, { categoryId: "category-1", amountCents: -100 });
    const user = await open();

    const panel = await openCategory(user, "Mercado");

    expect(totalOf("Mercado")).toBe("R$ 130,00Gastos em janeiro");
    expect(listed(panel)).toHaveLength(100);
    expect(panel.getByText("Mostrando os 100 mais recentes. Há mais.")).toBeInTheDocument();

    await user.click(panel.getByRole("button", { name: "Carregar mais" }));

    await waitFor(() => expect(listed(panel)).toHaveLength(130));
    expect(panel.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument();
    expect(searches()).toMatchObject([{ page: 1 }, { page: 2 }]);
  });

  it("lists each one once when others arrive before asking for more", async () => {
    api.transactions = transactions(130, { categoryId: "category-1" });
    const user = await open();
    const panel = await openCategory(user, "Mercado");
    const arrived = [1, 2, 3].map((number) =>
      transaction({
        id: `new-${number}`,
        description: `Nova ${number}`,
        categoryId: "category-1",
      }),
    );
    api.transactions = [...arrived, ...api.transactions];

    await user.click(panel.getByRole("button", { name: "Carregar mais" }));

    await waitFor(() =>
      expect(panel.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument(),
    );
    expect(listed(panel)).toHaveLength(130);
    expect(new Set(listed(panel)).size).toBe(130);
  });

  it("tells how many wait for review only once the whole list is loaded", async () => {
    api.transactions = transactions(130, { categoryId: "category-1" }).map((item, index) =>
      index === 0 || index === 129 ? { ...item, needsReview: true } : item,
    );
    const user = await open();
    const panel = await openCategory(user, "Mercado");

    expect(panel.queryByText(/no banco/)).not.toBeInTheDocument();

    await user.click(panel.getByRole("button", { name: "Carregar mais" }));

    expect(
      await panel.findByText(
        "2 lançamentos não aparecem mais no banco e ficam fora da soma e desta lista.",
      ),
    ).toBeInTheDocument();
  });

  it("offers to try again when more does not load", async () => {
    api.transactions = transactions(130, { categoryId: "category-1" });
    const user = await open();
    const panel = await openCategory(user, "Mercado");
    api.fail("POST /api/transactions/search", 400);

    await user.click(panel.getByRole("button", { name: "Carregar mais" }));
    expect(await panel.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar a lista toda.",
    );
    expect(listed(panel)).toHaveLength(100);
    api.responses.clear();

    await user.click(panel.getByRole("button", { name: "Tentar de novo" }));

    await waitFor(() => expect(listed(panel)).toHaveLength(130));
    expect(panel.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says when the list could not be updated after a correction", async () => {
    const user = await open();
    const panel = await openCategory(user, "Mercado");
    api.fail("POST /api/transactions/search", 400);

    await recategorize(user, panel, "Feira Exemplo", "Lazer");
    expect(await panel.findByRole("alert")).toBeInTheDocument();
    api.responses.clear();

    await user.click(panel.getByRole("button", { name: "Tentar de novo" }));

    await waitFor(() => expect(listed(panel)).toHaveLength(1));
    expect(panel.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows gray blocks while loading", async () => {
    api.respond("POST /api/transactions/search", () => new Promise<Response>(() => {}));
    const user = await open();

    await user.click(categoryRow("Mercado"));

    const panel = within(await screen.findByRole("dialog", { name: "Mercado" }));
    expect(panel.getByRole("status", { name: "Carregando" })).toBeInTheDocument();
    expect(totalOf("Mercado")).toBe("R$ 350,00Gastos em janeiro");
  });

  it("offers to try again when the list does not load", async () => {
    api.fail("POST /api/transactions/search", 400);
    const user = await open();
    await user.click(categoryRow("Mercado"));
    const panel = within(await screen.findByRole("dialog", { name: "Mercado" }));
    const retry = await panel.findByRole("button", { name: "Tentar de novo" });
    api.responses.clear();

    await user.click(retry);

    await waitFor(() => expect(listed(panel)).toHaveLength(2));
  });

  it("shows the list of another row, with nothing of the one before", async () => {
    const user = await open();
    await openCategory(user, "Mercado");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const panel = await openCategory(user, "Lazer");

    expect(listed(panel)).toEqual(["Cinema Exemplo15/01, Lazer, Cartão 0000−R$ 100,00"]);
  });

  it("opens in a drawer on mobile, with the total in its header", async () => {
    stubMobileViewport();
    const user = await open();

    const panel = await openCategory(user, "Mercado");

    expect(totalOf("Mercado")).toBe("R$ 350,00Gastos em janeiro");
    expect(panel.getByRole("button", { name: "Fechar" })).toBeInTheDocument();
    expect(listed(panel)).toHaveLength(2);
  });
});
