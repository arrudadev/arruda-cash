import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "@/routes";
import { account, bank, overview } from "../../../../test/web/accounts-fixtures";
import { waysToDismiss } from "../../../../test/web/accounts-screen";
import { category } from "../../../../test/web/categories-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderRouter } from "../../../../test/web/render-app";
import { syncStatus } from "../../../../test/web/sync-fixtures";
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
  api.transactions = [transaction()];
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
});

function render(address = "") {
  router = createMemoryRouter(routes, { initialEntries: [`/transactions${address}`] });
  return renderRouter(router);
}

async function open(address = "") {
  const user = render(address);
  await screen.findByRole("heading", { level: 1 });
  await loaded();
  return user;
}

const loaded = () =>
  waitFor(() => {
    expect(screen.queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument();
    expect(document.querySelector("[aria-busy=true]")).not.toBeInTheDocument();
  });
const main = () => within(screen.getByRole("main"));
const searches = () =>
  api.requests.filter(({ path }) => path === "/api/transactions/search").map(({ body }) => body);
const address = () => router.state.location.search;
const row = (description: string) => {
  const item = main().getByText(description).closest("tr, li");
  if (!item) {
    throw new Error(`No row for ${description}`);
  }
  return item;
};
const monthButton = () => main().getByRole("button", { name: /^Mês: / });
async function openMonths(user: UserEvent) {
  await user.click(monthButton());
  return within(await screen.findByRole("dialog", { name: "Escolher mês" }));
}
async function choose(user: UserEvent, field: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
}

describe("transactions list", () => {
  it("shows gray blocks while loading", async () => {
    api.respond("POST /api/transactions/search", () => new Promise<Response>(() => {}));
    render();

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Lançamentos");
    expect(main().getByRole("status", { name: "Carregando" })).toBeInTheDocument();
  });

  it.each(["POST /api/transactions/search", "GET /api/accounts"])(
    "offers to try again when %s fails",
    async (route) => {
      api.fail(route, 400);
      const user = render();

      expect(await screen.findByText("Não foi possível carregar")).toBeInTheDocument();
      api.responses.clear();
      await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

      expect(await screen.findByText("Mercado Exemplo")).toBeInTheDocument();
    },
  );

  it("asks for the first page of the current month", async () => {
    await open();

    expect(searches()).toEqual([{ view: "all", month: "2026-01", page: 1, pageSize: 25 }]);
    expect(main().getByText("Sincronizado hoje às 12h00")).toBeInTheDocument();
    expect(monthButton()).toHaveTextContent("janeiro de 2026");
  });

  it("shows the date, the account, the amount and what each one is", async () => {
    api.overview = overview({
      banks: [
        bank({
          accounts: [
            account({ displayName: "Dia a dia" }),
            account({ id: "account-2", originalName: "Cartão 0000", type: "credit_card" }),
          ],
        }),
      ],
    });
    api.transactions = [
      transaction({ installment: { number: 3, total: 10 } }),
      transaction({ id: "2", description: "Loja Exemplo", amountCents: 4117 }),
      transaction({ id: "3", description: "Padaria", date: "2026-01-14", accountId: "account-1" }),
    ];
    await open();

    const cells = (description: string) =>
      within(row(description) as HTMLElement)
        .getAllByRole("cell")
        .map((cell) => cell.textContent?.replace(/\s/g, " "));
    // The date and the account are also under the description, for the widths that have no column for them.
    expect(cells("Mercado Exemplo")).toEqual([
      "15/01",
      "Mercado Exemplo3 de 1015/01, Cartão 0000",
      "Sem categoria",
      "Cartão 0000",
      "−R$ 341,17",
      "",
    ]);
    expect(cells("Loja Exemplo")[1]).toBe("Loja ExemploEstorno15/01, Cartão 0000");
    expect(cells("Padaria")[0]).toBe("14/01");
    expect(cells("Padaria")[3]).toBe("Dia a dia");
  });

  it("shows items instead of a table on mobile", async () => {
    stubMobileViewport();
    await open();

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(main().queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(row("Mercado Exemplo")).toHaveTextContent(
      "Mercado Exemplo15/01, Sem categoria−R$ 341,17",
    );
    expect(monthButton()).toHaveTextContent("janeiro de 2026");
  });

  it.each([
    [1, "1 lançamento desse mês está na aba Ignorados."],
    [2, "2 lançamentos desse mês estão na aba Ignorados."],
  ])("points to the ignored when the month has nothing else (%i)", async (count, description) => {
    api.transactions = Array.from({ length: count }, (_, index) =>
      transaction({ id: `${index}`, ignoredReason: "other" }),
    );
    const user = await open();

    expect(main().getByText("Nada nos gastos de janeiro de 2026")).toBeInTheDocument();
    expect(main().getByText(description)).toBeInTheDocument();
    await user.click(main().getByRole("button", { name: "Ver ignorados" }));

    expect(await main().findAllByText("Mercado Exemplo")).toHaveLength(count);
    expect(address()).toBe("?view=ignored");
  });

  describe("month picker", () => {
    it("opens on the selected month and applies another one, in the address", async () => {
      api.transactions = [transaction({ date: "2025-12-10" })];
      const user = await open();
      expect(main().getByText("Nenhum lançamento em janeiro de 2026")).toBeInTheDocument();

      const months = await openMonths(user);
      const selected = months.getByRole("button", { name: "janeiro de 2026" });
      expect(selected).toHaveAttribute("aria-pressed", "true");
      expect(selected).toHaveAttribute("aria-current", "date");
      await waitFor(() => expect(selected).toHaveFocus());
      await user.click(months.getByRole("button", { name: "Ano anterior" }));
      await user.click(months.getByRole("button", { name: "dezembro de 2025" }));

      expect(await screen.findByText("Mercado Exemplo")).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(monthButton()).toHaveAccessibleName("Mês: dezembro de 2025");
      expect(monthButton()).toHaveFocus();
      expect(address()).toBe("?month=2025-12");
      expect(searches().at(-1)).toEqual({ view: "all", month: "2025-12", page: 1, pageSize: 25 });
    });

    it("tells the current month from the selected one and goes back to it", async () => {
      const user = await open("?month=2026-03");
      const months = await openMonths(user);
      const current = months.getByRole("button", { name: "janeiro de 2026" });
      expect(current).toHaveAttribute("aria-current", "date");
      expect(current).toHaveAttribute("aria-pressed", "false");
      expect(months.getByRole("button", { pressed: true })).toHaveAccessibleName("março de 2026");

      await user.click(months.getByRole("button", { name: "Mês atual" }));

      expect(await screen.findByText("Mercado Exemplo")).toBeInTheDocument();
      expect(address()).toBe("");
    });

    it("moves with the keyboard, also to another year", async () => {
      const user = await open();
      monthButton().focus();
      await user.keyboard("{Enter}");
      const months = within(await screen.findByRole("dialog", { name: "Escolher mês" }));
      const focused = (name: string) =>
        waitFor(() => expect(months.getByRole("button", { name })).toHaveFocus());
      await focused("janeiro de 2026");

      await user.keyboard("{ArrowDown}{ArrowRight}");
      await focused("maio de 2026");
      await user.keyboard("{PageDown}{ArrowUp}{ArrowUp}");
      await focused("novembro de 2026");
      await user.keyboard("{PageUp}{ArrowLeft}");
      await focused("outubro de 2025");
      await user.keyboard("{Enter}");

      await waitFor(() => expect(address()).toBe("?month=2025-10"));
      await waitFor(() => expect(monthButton()).toHaveFocus());
    });

    it("follows the month when the person goes back with it open", async () => {
      const user = await open("?month=2025-12");
      await user.click((await openMonths(user)).getByRole("button", { name: "Mês atual" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      const months = await openMonths(user);

      await act(() => router.navigate(-1));

      expect(months.getByRole("button", { pressed: true })).toHaveAccessibleName(
        "dezembro de 2025",
      );
    });

    it("closes without changing anything, and forgets the year it was showing", async () => {
      vi.spyOn(window, "scrollTo").mockImplementation(() => {});
      api.transactions = transactions(30);
      const user = await open("?page=2");
      const months = await openMonths(user);
      await user.click(months.getByRole("button", { name: "Próximo ano" }));
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

      const again = await openMonths(user);
      await user.click(again.getByRole("button", { name: "janeiro de 2026" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(address()).toBe("?page=2");
    });

    it.each([
      ["2000-05", "Ano anterior", "Próximo ano"],
      ["2099-05", "Próximo ano", "Ano anterior"],
    ])("stops at the ends of what the address accepts: %s", async (month, end, other) => {
      const user = await open(`?month=${month}`);

      const months = await openMonths(user);

      expect(months.getByRole("button", { name: end })).toHaveAttribute("aria-disabled", "true");
      expect(months.getByRole("button", { name: other })).not.toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });
  });

  it("does not say that a month is empty before it loads", async () => {
    const user = await open("?month=2025-11");
    api.respond("POST /api/transactions/search", () => new Promise<Response>(() => {}));

    await user.click((await openMonths(user)).getByRole("button", { name: "Mês atual" }));

    expect(main().getByRole("status", { name: "Carregando" })).toBeInTheDocument();
    expect(screen.queryByText(/^Nenhum lançamento/)).not.toBeInTheDocument();
  });

  it.each([
    "?month=2026-13&page=-1&view=other&account=unknown&category=unknown",
    "?month=x&page=1.5",
  ])("ignores what makes no sense in the address: %s", async (wrong) => {
    await open(wrong);

    await waitFor(() =>
      expect(searches().at(-1)).toEqual({ view: "all", month: "2026-01", page: 1, pageSize: 25 }),
    );
    expect(await screen.findByText("Mercado Exemplo")).toBeInTheDocument();
  });

  describe("pagination", () => {
    beforeEach(() => {
      vi.spyOn(window, "scrollTo").mockImplementation(() => {});
      api.transactions = transactions(64);
    });

    it("goes through the pages, in the address", async () => {
      const user = await open();
      const next = () => main().getByRole("button", { name: "Próxima página" });
      const previous = () => main().getByRole("button", { name: "Página anterior" });
      expect(main().getByText("1 a 25 de 64 lançamentos")).toBeInTheDocument();
      expect(main().getByText("Página 1 de 3")).toBeInTheDocument();
      expect(previous()).toBeDisabled();

      await user.click(next());
      expect(await screen.findByText("Compra 26")).toBeInTheDocument();
      expect(address()).toBe("?page=2");
      expect(window.scrollTo).toHaveBeenCalledWith({ top: 0 });

      await user.click(next());
      expect(await screen.findByText("51 a 64 de 64 lançamentos")).toBeInTheDocument();
      expect(next()).toBeDisabled();

      await user.click(previous());
      await user.click(previous());
      expect(await screen.findByText("Compra 1")).toBeInTheDocument();
      expect(address()).toBe("");
    });

    it("has no buttons for a single page", async () => {
      api.transactions = [transaction()];
      await open();

      expect(main().getByText("1 a 1 de 1 lançamento")).toBeInTheDocument();
      expect(main().queryByText(/^Página/)).not.toBeInTheDocument();
    });

    it("goes to the last page when the address is past it", async () => {
      await open("?page=9");

      expect(await screen.findByText("Página 3 de 3")).toBeInTheDocument();
      expect(await screen.findByText("Compra 64")).toBeInTheDocument();
      expect(address()).toBe("?page=3");
    });

    it("keeps a page of the address while the total shown is of another answer", async () => {
      const user = await open("?account=account-1");
      await choose(user, "Conta", "Todas as contas");
      await loaded();
      await choose(user, "Conta", "Conta corrente");
      await loaded();

      await act(() => router.navigate("/transactions?page=3"));

      expect(await screen.findByText("Página 3 de 3")).toBeInTheDocument();
      expect(address()).toBe("?page=3");
    });

    it("goes back to the first page when a filter changes", async () => {
      const user = await open("?page=3");

      await choose(user, "Conta", "Cartão 0000");

      expect(await screen.findByText("Página 1 de 3")).toBeInTheDocument();
      expect(address()).toBe("?account=account-2");
    });
  });

  describe.each([
    ["desktop", () => {}],
    ["mobile", stubMobileViewport],
  ])("page size on %s", (_, arrange) => {
    const sizeSelect = () => main().getByRole("combobox", { name: "Itens por página" });
    const range = () => main().getByText(/ a \d+ de \d+ /).textContent;
    const next = () => main().getByRole("button", { name: "Próxima página" });
    const chooseSize = async (user: UserEvent, size: number) => {
      await choose(user, "Itens por página", `${size} por página`);
      await loaded();
    };
    const goTo = async (user: UserEvent, page: number) => {
      for (let current = 1; current < page; current++) {
        await user.click(next());
        await loaded();
      }
    };

    beforeEach(() => {
      arrange();
      vi.spyOn(window, "scrollTo").mockImplementation(() => {});
      api.transactions = transactions(120);
    });

    it("asks for the chosen size, from the first page", async () => {
      const user = await open();
      expect(sizeSelect()).toHaveTextContent("25 por página");
      await goTo(user, 3);

      await chooseSize(user, 50);

      expect(range()).toBe("1 a 50 de 120 lançamentos");
      expect(sizeSelect()).toHaveTextContent("50 por página");
      expect(address()).toBe("");
      expect(searches().at(-1)).toEqual({ view: "all", month: "2026-01", page: 1, pageSize: 50 });
    });

    it("goes to the top when the size changes", async () => {
      const user = await open();

      await chooseSize(user, 50);

      expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0 });
    });

    // The API answers in the browser before the router delivers the new address, and a page asked for with the old
    // one could then be past the end and take the place of the first.
    it("asks only for the first page of the chosen size", async () => {
      const user = await open();
      await goTo(user, 3);
      const before = searches().length;

      await chooseSize(user, 50);

      expect(searches().slice(before)).toEqual([
        { view: "all", month: "2026-01", page: 1, pageSize: 50 },
      ]);
    });

    it("remembers the size the next time", async () => {
      const user = await open();
      await chooseSize(user, 100);
      expect(localStorage.getItem("pageSize")).toBe("100");

      cleanup();
      api.requests.length = 0;
      await open();

      expect(range()).toBe("1 a 100 de 120 lançamentos");
      expect(searches()).toEqual([{ view: "all", month: "2026-01", page: 1, pageSize: 100 }]);
    });

    it.each([
      ["ignored", { ignoredReason: "other" }],
      ["review", { needsReview: true }],
    ] as const)("applies the size to the tab of %s", async (view, changes) => {
      api.transactions = transactions(64, changes);
      const user = await open(`?view=${view}&page=2`);

      await chooseSize(user, 50);

      expect(range()).toBe("1 a 50 de 64 lançamentos");
      expect(address()).toBe(`?view=${view}`);
      expect(searches().at(-1)).toMatchObject({ view, page: 1, pageSize: 50 });
    });

    it("keeps what is shown until the answer comes", async () => {
      const user = await open();
      api.respond("POST /api/transactions/search", () => new Promise<Response>(() => {}));

      await choose(user, "Itens por página", "50 por página");

      expect(main().getByText("Compra 25")).toBeInTheDocument();
      expect(document.querySelector("[aria-busy=true]")).toBeInTheDocument();
      expect(main().queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument();
    });

    it("goes to the first page, not to the last one of an answer kept in memory", async () => {
      localStorage.setItem("pageSize", "50");
      api.transactions = transactions(64);
      // Keeps the answer for a third page of 50, which 64 transactions do not have.
      const user = await open("?page=3");
      await waitFor(() => expect(address()).toBe("?page=2"));
      await loaded();
      await chooseSize(user, 25);
      await goTo(user, 3);

      await chooseSize(user, 50);

      expect(range()).toBe("1 a 50 de 64 lançamentos");
      expect(address()).toBe("");
    });

    it("goes to the last page of the chosen size when the address is past it", async () => {
      localStorage.setItem("pageSize", "50");

      await open("?page=9");

      expect(await screen.findByText("Página 3 de 3")).toBeInTheDocument();
      expect(address()).toBe("?page=3");
    });

    it("does not go back to a page that the chosen size does not have", async () => {
      const user = await open();
      await goTo(user, 5);
      await chooseSize(user, 100);

      await act(() => router.navigate(-1));
      await loaded();

      await waitFor(() => expect(address()).toBe("?page=2"));
      expect(range()).toBe("101 a 120 de 120 lançamentos");
    });
  });

  describe("filters", () => {
    beforeEach(() => {
      api.transactions = [
        transaction(),
        transaction({ id: "2", description: "Padaria", accountId: "account-1" }),
      ];
    });

    it("searches the description without putting the text in any address", async () => {
      const user = await open("?page=2");

      await user.type(screen.getByRole("searchbox", { name: "Buscar na descrição" }), " padaria ");

      await waitFor(() => expect(screen.queryByText("Mercado Exemplo")).not.toBeInTheDocument());
      expect(main().getByText("Padaria")).toBeInTheDocument();
      expect(searches().at(-1)).toEqual({
        view: "all",
        month: "2026-01",
        page: 1,
        pageSize: 25,
        text: "padaria",
      });
      expect(searches().filter((body) => JSON.stringify(body).includes("text"))).toHaveLength(1);
      expect(address()).toBe("");
      const urls = fetchMock.mock.calls.map(([input]) => String(input));
      expect(urls.join()).not.toContain("padaria");
      expect(screen.getByRole("searchbox")).toHaveAttribute("maxlength", "100");
      expect(screen.getByRole("searchbox")).toHaveFocus();
    });

    it("clears a search that finds nothing", async () => {
      const user = await open();

      await user.type(screen.getByRole("searchbox"), "farmácia");
      expect(await screen.findByText("Nenhum lançamento encontrado")).toBeInTheDocument();
      expect(main().getByText(/^Nada em janeiro de 2026 combina/)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Limpar busca" }));

      expect(await screen.findByText("Mercado Exemplo")).toBeInTheDocument();
      expect(screen.getByRole("searchbox")).toHaveValue("");
      expect(screen.getByRole("searchbox")).toHaveFocus();
    });

    it("filters by account, by its ID in the address", async () => {
      const user = await open();

      await choose(user, "Conta", "Conta corrente");
      await waitFor(() => expect(screen.queryByText("Mercado Exemplo")).not.toBeInTheDocument());
      expect(main().getByText("Padaria")).toBeInTheDocument();
      expect(address()).toBe("?account=account-1");

      await choose(user, "Conta", "Todas as contas");
      expect(await screen.findByText("Mercado Exemplo")).toBeInTheDocument();
      expect(address()).toBe("");
    });

    it("offers only the accounts that are on, in banks that are active", async () => {
      api.overview = overview({
        banks: [
          bank({
            accounts: [
              account(),
              account({ id: "gone", originalName: "Conta sumida", isMissing: true }),
              account({ id: "off", originalName: "Conta desligada", syncEnabled: false }),
            ],
          }),
          bank({
            id: "bank-2",
            name: "Banco sem contas",
            accounts: [account({ id: "off-2", originalName: "Poupança", syncEnabled: false })],
          }),
          bank({
            id: "bank-3",
            name: "Banco inativo",
            active: false,
            accounts: [account({ id: "account-4", originalName: "Conta antiga" })],
          }),
        ],
      });
      const user = await open();

      await user.click(screen.getByRole("combobox", { name: "Conta" }));

      const options = await screen.findAllByRole("option");
      expect(options.map((option) => option.textContent)).toEqual([
        "Todas as contas",
        "Conta corrente",
        "Conta sumida",
      ]);
      expect(screen.getByText("Banco Exemplo")).toBeInTheDocument();
      expect(screen.queryByText("Banco sem contas")).not.toBeInTheDocument();
      expect(screen.queryByText("Banco inativo")).not.toBeInTheDocument();
    });

    const inactive = bank({
      active: false,
      accounts: [account({ id: "account-3", originalName: "Poupança" })],
    });

    it.each([
      ["is off", bank()],
      ["is in an inactive bank", inactive],
    ])("ignores an account in the address that %s", async (_, stored) => {
      api.overview = overview({ banks: [stored] });
      api.transactions = [transaction({ accountId: "account-3" })];
      await open("?account=account-3");

      await waitFor(() => expect(searches().at(-1)).not.toHaveProperty("accountId"));
      expect(await screen.findByText("Mercado Exemplo")).toBeInTheDocument();
      expect(row("Mercado Exemplo")).toHaveTextContent("Poupança");
      expect(screen.getByRole("combobox", { name: "Conta" })).toHaveTextContent("Todas as contas");
    });

    it("clears the filter of an account that has nothing", async () => {
      api.transactions = [transaction()];
      const user = await open("?account=account-1");

      expect(main().getByText("Nenhum lançamento nesta conta")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Limpar filtros" }));

      expect(await screen.findByText("Mercado Exemplo")).toBeInTheDocument();
    });

    it("filters in a drawer on mobile, beside the search", async () => {
      stubMobileViewport();
      const user = await open();
      const toolbar = within(screen.getByRole("searchbox").closest("search") as HTMLElement);

      await user.click(toolbar.getByRole("button", { name: "Filtrar" }));
      const drawer = within(await screen.findByRole("dialog", { name: "Filtrar lançamentos" }));
      expect(drawer.getByRole("button", { name: "Limpar filtros" })).toBeDisabled();
      expect(drawer.getByRole("button", { name: "Ver 2 lançamentos" })).toBeInTheDocument();

      expect(drawer.queryByRole("searchbox")).not.toBeInTheDocument();

      await user.click(drawer.getByRole("combobox", { name: "Conta" }));
      expect(await screen.findAllByRole("option")).toHaveLength(3);
      await user.click(screen.getByRole("option", { name: "Cartão 0000" }));
      await user.click(await drawer.findByRole("button", { name: "Ver 1 lançamento" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(main().getByRole("button", { name: /^Filtrar\s?, 1 ativo$/ })).toBeInTheDocument();
      expect(main().queryByText("Padaria")).not.toBeInTheDocument();
    });

    it("neither counts nor clears the search with the filters", async () => {
      stubMobileViewport();
      const user = await open("?account=account-1");

      await user.type(screen.getByRole("searchbox"), "padaria");
      await waitFor(() => expect(searches().at(-1)).toMatchObject({ text: "padaria" }));
      await user.click(main().getByRole("button", { name: /^Filtrar\s?, 1 ativo$/ }));
      const drawer = within(await screen.findByRole("dialog", { name: "Filtrar lançamentos" }));
      await user.click(drawer.getByRole("button", { name: "Limpar filtros" }));

      await waitFor(() => expect(searches().at(-1)).not.toHaveProperty("accountId"));
      expect(searches().at(-1)).toMatchObject({ text: "padaria" });
      expect(drawer.getByRole("button", { name: "Limpar filtros" })).toBeDisabled();
      await user.click(await drawer.findByRole("button", { name: "Ver 1 lançamento" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.getByRole("searchbox")).toHaveValue("padaria");
      expect(main().getByRole("button", { name: "Filtrar" })).toBeInTheDocument();
    });
  });

  describe("nothing imported yet", () => {
    beforeEach(() => {
      api.transactions = [];
    });

    it("sends to the choice of accounts", async () => {
      api.overview = overview({ firstChoice: true });
      api.sync = syncStatus({ state: "idle", lastCompletedAt: null });
      const user = await open();

      expect(await screen.findByText("Nenhum lançamento ainda")).toBeInTheDocument();
      expect(main().getByText("Escolha as contas para importar até 12 meses.")).toBeInTheDocument();
      expect(main().queryByRole("combobox")).not.toBeInTheDocument();
      expect(main().queryByRole("button", { name: /^Mês/ })).not.toBeInTheDocument();
      // It would confirm a choice that was not made.
      expect(main().queryByRole("button", { name: "Sincronizar" })).not.toBeInTheDocument();
      await user.click(main().getByRole("link", { name: "Escolher contas" }));

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Bancos e cartões");
    });

    it("asks to wait while the first synchronization runs", async () => {
      api.sync = syncStatus({ state: "running", lastCompletedAt: null });
      await open();

      expect(
        await screen.findByText("Eles aparecem aqui quando a sincronização terminar."),
      ).toBeInTheDocument();
      expect(main().queryByRole("link", { name: "Escolher contas" })).not.toBeInTheDocument();
    });
  });

  describe("synchronization", () => {
    it("starts and keeps the list usable", async () => {
      const user = await open();

      await user.click(main().getByRole("button", { name: "Sincronizar" }));

      expect(await screen.findByText("Sincronizando")).toBeInTheDocument();
      expect(main().getByRole("button", { name: "Sincronizar" })).toBeDisabled();
      expect(main().getByText("Mercado Exemplo")).toBeInTheDocument();
      expect(monthButton()).toBeEnabled();
    });

    it("does not offer it to who cannot synchronize", async () => {
      api.overview = overview({ canSync: false });
      await open();

      expect(main().queryByRole("button", { name: "Sincronizar" })).not.toBeInTheDocument();
    });

    it.each([
      ["expired", "A autorização venceu. Renove no Meu Pluggy.", 1],
      ["not_found", "Não encontramos essa conexão. Confira o ID deste banco.", 0],
      ["failed", "Pode faltar algum lançamento. Tente de novo em alguns minutos.", 0],
    ] as const)("says that the bank %s", async (status, text, links) => {
      api.overview = overview({ banks: [bank({ status })] });
      await open();

      expect(main().getByText("Não foi possível atualizar: Banco Exemplo")).toBeInTheDocument();
      expect(main().getByText(text)).toBeInTheDocument();
      expect(main().queryAllByRole("link", { name: "Abrir o Meu Pluggy" })).toHaveLength(links);
      expect(main().getByText("Mercado Exemplo")).toBeInTheDocument();
    });

    it("names the bank of an account that failed", async () => {
      api.sync = syncStatus({ failedAccountIds: ["account-2"] });
      await open();

      expect(main().getByText("Não foi possível atualizar: Banco Exemplo")).toBeInTheDocument();
    });
  });
});

describe("transactions to review", () => {
  const warning = "O banco não mostra mais este lançamento. Ele pode ter sido cancelado.";

  beforeEach(() => {
    api.transactions = [
      transaction(),
      transaction({ id: "gone", description: "Assinatura", needsReview: true }),
      transaction({ id: "old", description: "Hotel", date: "2025-08-02", needsReview: true }),
    ];
  });

  async function openPanel(user: UserEvent, description = "Assinatura") {
    await user.click(main().getByRole("button", { name: description }));
    return within(await screen.findByRole("dialog", { name: description }));
  }

  const notice = (count: number) =>
    count === 1
      ? "1 lançamento não aparece mais no banco"
      : `${count} lançamentos não aparecem mais no banco`;

  it("points out what vanished and shows the ones of every month", async () => {
    const user = await open("?month=2026-01");
    expect(main().getByRole("tab", { name: "Gastos 2" })).toHaveAttribute("aria-selected", "true");
    expect(main().getByText(notice(2))).toBeInTheDocument();
    expect(row("Assinatura")).toHaveTextContent("Não aparece mais no banco");
    expect(row("Mercado Exemplo")).not.toHaveTextContent("Não aparece mais no banco");

    await user.click(main().getByRole("button", { name: "Revisar" }));

    expect(await screen.findByText("Hotel")).toBeInTheDocument();
    expect(row("Hotel")).toHaveTextContent("02/08/2025");
    expect(main().getByRole("tab", { name: "A revisar 2" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(main().queryByText("Mercado Exemplo")).not.toBeInTheDocument();
    expect(main().queryByText(notice(2))).not.toBeInTheDocument();
    expect(address()).toBe("?month=2026-01&view=review&reason=missing");

    await user.click(main().getByRole("tab", { name: /^Gastos/ }));
    expect(await screen.findByText("Mercado Exemplo")).toBeInTheDocument();
  });

  it("keeps one", async () => {
    const user = await open();
    const panel = await openPanel(user);
    expect(panel.getByText(warning)).toBeInTheDocument();
    expect(panel.getByText("15 de janeiro, quinta, Cartão 0000")).toBeInTheDocument();

    await user.click(panel.getByRole("button", { name: "Manter" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.requests).toContainEqual({
      method: "POST",
      path: "/api/transactions/gone/keep",
      body: undefined,
    });
    expect(main().getByText(notice(1))).toBeInTheDocument();
    expect(row("Assinatura")).not.toHaveTextContent("Não aparece mais no banco");
  });

  it.each(waysToDismiss)("closes the panel with %s and changes nothing", async (_, dismiss) => {
    const user = await open();
    await openPanel(user);

    await dismiss(user);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(main().getByText(notice(2))).toBeInTheDocument();
  });

  it("removes one only after confirming", async () => {
    const user = await open();
    const removals = () => api.requests.filter(({ method }) => method === "DELETE");
    const panel = await openPanel(user);

    await user.click(panel.getByRole("button", { name: "Remover" }));
    const dialog = () => screen.findByRole("dialog", { name: "Remover este lançamento?" });
    await user.click(within(await dialog()).getByRole("button", { name: "Cancelar" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Remover este lançamento?" }),
      ).not.toBeInTheDocument(),
    );
    expect(removals()).toHaveLength(0);

    await user.click(panel.getByRole("button", { name: "Remover" }));
    await user.click(within(await dialog()).getByRole("button", { name: "Remover" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(removals().map(({ path }) => path)).toEqual(["/api/transactions/gone"]);
    expect(main().queryByText("Assinatura")).not.toBeInTheDocument();
  });

  it.each([
    [500, "INTERNAL_ERROR", "Não foi possível concluir a operação. Tente novamente."],
    [
      404,
      "NOT_FOUND",
      "O banco voltou a mostrar este lançamento, ou ele já foi mantido ou removido.",
    ],
  ])("says why it could not keep or remove: %i", async (status, code, text) => {
    api.fail("POST /api/transactions/gone/keep", status, code);
    api.fail("DELETE /api/transactions/gone", status, code);
    const user = await open();
    const panel = await openPanel(user);

    await user.click(panel.getByRole("button", { name: "Manter" }));
    expect(await panel.findByText(text)).toBeInTheDocument();

    await user.click(panel.getByRole("button", { name: "Remover" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Remover este lançamento?" }));
    await user.click(dialog.getByRole("button", { name: "Remover" }));
    expect(await dialog.findByText(text)).toBeInTheDocument();
  });

  it("goes to the page before when the last page empties", async () => {
    api.transactions = [
      ...transactions(25, { needsReview: true }),
      // With a category, so that keeping it takes it out of the review.
      transaction({
        id: "gone",
        description: "Assinatura",
        needsReview: true,
        categoryId: "category-1",
      }),
    ];
    api.categories = [category()];
    const user = await open("?view=review&page=2");
    const panel = await openPanel(user);

    await user.click(panel.getByRole("button", { name: "Manter" }));

    expect(await screen.findByText("Compra 25")).toBeInTheDocument();
    expect(address()).toBe("?view=review");
  });

  it("says when the account has nothing to review", async () => {
    await open("?view=review&account=account-1");

    expect(main().getByText("Ela não tem nada para revisar.")).toBeInTheDocument();
  });

  it("says when there is nothing left", async () => {
    api.transactions = [transaction({ categoryId: "category-1" })];
    api.categories = [category()];
    await open("?view=review");

    expect(main().getByText("Nada para revisar")).toBeInTheDocument();
    expect(
      main().getByText(
        "Aparecem aqui os lançamentos sem categoria de janeiro de 2026 e os que o banco deixar de mostrar, de qualquer mês.",
      ),
    ).toBeInTheDocument();
  });
});

describe("what has no category in the review", () => {
  beforeEach(() => {
    api.categories = [category()];
    api.transactions = [
      transaction({ id: "loose", description: "Padaria" }),
      transaction({ id: "done", description: "Mercado", categoryId: "category-1" }),
      transaction({ id: "out", description: "Fatura", ignoredReason: "card_bill" }),
      transaction({ id: "gone", description: "Assinatura", needsReview: true }),
      transaction({ id: "december", description: "Cinema", date: "2025-12-10" }),
      transaction({ id: "old", description: "Hotel", date: "2025-08-02", needsReview: true }),
    ];
  });

  const listed = () =>
    main()
      .queryAllByRole("button", { name: /^(Padaria|Mercado|Fatura|Assinatura|Cinema|Hotel)$/ })
      .map((button) => button.textContent);
  const shows = (...descriptions: string[]) =>
    waitFor(() => expect(listed()).toEqual(descriptions));
  const reviewTab = (count: number) => main().getByRole("tab", { name: `A revisar ${count}` });

  it("is listed with what vanished, only of the open month, each one once", async () => {
    await open("?view=review");

    expect(listed()).toEqual(["Padaria", "Assinatura", "Hotel"]);
    expect(reviewTab(3)).toBeInTheDocument();
    expect(
      main().getByText(
        "Sem categoria em janeiro, e o que o banco deixou de mostrar, de qualquer mês.",
      ),
    ).toBeInTheDocument();
  });

  it("follows the month, and what vanished does not", async () => {
    const user = await open("?view=review");

    const months = await openMonths(user);
    await user.click(months.getByRole("button", { name: "Ano anterior" }));
    await user.click(months.getByRole("button", { name: "dezembro de 2025" }));

    await shows("Assinatura", "Cinema", "Hotel");
    expect(address()).toBe("?view=review&month=2025-12");
    expect(searches().at(-1)).toMatchObject({ view: "review", month: "2025-12" });
  });

  it.each([
    [
      "Sumiu do banco",
      "missing",
      ["Assinatura", "Hotel"],
      "O que o banco deixou de mostrar, de qualquer mês.",
      "O filtro achou 2 lançamentos, que não contam nos totais.",
    ],
    [
      "Sem categoria",
      "uncategorized",
      ["Padaria"],
      "O que conta em janeiro e está sem categoria.",
      "O filtro achou 1 lançamento, somando R$ 341,17.",
    ],
  ])("can be narrowed to %s", async (option, reason, expected, explanation, found) => {
    const user = await open("?view=review");

    await choose(user, "Motivo", option);

    await shows(...expected);
    expect(address()).toBe(`?view=review&reason=${reason}`);
    expect(searches().at(-1)).toMatchObject({ reviewReason: reason });
    expect(reviewTab(expected.length)).toBeInTheDocument();
    expect(main().getByText(explanation)).toBeInTheDocument();
    expect(
      main()
        .getByText(/ achou /)
        .textContent?.replace(/\s/g, " "),
    ).toBe(found);

    await choose(user, "Motivo", "Tudo a revisar");
    await shows("Padaria", "Assinatura", "Hotel");
    expect(address()).toBe("?view=review");
  });

  it("narrows only the review, and comes back to it", async () => {
    const user = await open("?view=review&reason=missing");

    await user.click(main().getByRole("tab", { name: /^Gastos/ }));
    await shows("Padaria", "Mercado", "Assinatura");

    expect(searches().at(-1)).not.toHaveProperty("reviewReason");
    expect(screen.queryByRole("combobox", { name: "Motivo" })).not.toBeInTheDocument();
    await user.click(main().getByRole("tab", { name: /^A revisar/ }));
    await shows("Assinatura", "Hotel");
  });

  it("forgets a reason in the address that there is not", async () => {
    await open("?view=review&reason=other");

    expect(searches().at(-1)).not.toHaveProperty("reviewReason");
  });

  it("opens in the panel of the transaction, and leaves once it has a category", async () => {
    const user = await open("?view=review");

    await user.click(main().getByRole("button", { name: "Padaria" }));
    const panel = within(await screen.findByRole("dialog", { name: "Padaria" }));
    expect(panel.queryByRole("button", { name: "Manter" })).not.toBeInTheDocument();
    await user.click(panel.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Mercado" }));
    await user.click(panel.getByRole("button", { name: "Salvar" }));

    await shows("Assinatura", "Hotel");
    expect(reviewTab(2)).toBeInTheDocument();
  });

  it("stays when a vanished one without it is kept", async () => {
    const user = await open("?view=review");

    await user.click(main().getByRole("button", { name: "Assinatura" }));
    await user.click(await screen.findByRole("button", { name: "Manter" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() =>
      expect(row("Assinatura")).not.toHaveTextContent("Não aparece mais no banco"),
    );
    expect(reviewTab(3)).toBeInTheDocument();
  });

  it("has no notice above the list, which is only of what vanished", async () => {
    api.transactions = [transaction()];
    await open();

    expect(main().getByRole("tab", { name: "A revisar 1" })).toBeInTheDocument();
    expect(main().queryByText(/não aparece/)).not.toBeInTheDocument();
    expect(main().queryByRole("button", { name: "Revisar" })).not.toBeInTheDocument();
  });

  it.each([
    ["missing", "Nada sumiu do banco"],
    ["uncategorized", "Nada sem categoria em janeiro de 2026"],
  ])("says when there is nothing of what is %s", async (reason, title) => {
    api.transactions = [transaction({ categoryId: "category-1" })];
    const user = await open(`?view=review&reason=${reason}`);

    expect(main().getByText(title)).toBeInTheDocument();
    await user.click(main().getByRole("button", { name: "Limpar filtros" }));

    expect(await main().findByText("Nada para revisar")).toBeInTheDocument();
    expect(address()).toBe("?view=review");
  });

  it("says when there is nothing with the reason and another filter", async () => {
    await open("?view=review&reason=missing&category=category-1");

    expect(main().getByText("Nenhum lançamento com esses filtros")).toBeInTheDocument();
    expect(main().getByText("Nada na revisão.")).toBeInTheDocument();
  });

  it("is narrowed in the filters on a phone, as one of them", async () => {
    stubMobileViewport();
    const user = await open("?view=review");
    expect(monthButton()).toBeInTheDocument();

    await user.click(main().getByRole("button", { name: "Filtrar" }));
    const drawer = within(await screen.findByRole("dialog", { name: "Filtrar lançamentos" }));
    await choose(user, "Motivo", "Sumiu do banco");
    await user.click(await drawer.findByRole("button", { name: "Ver 2 lançamentos" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(main().getByRole("button", { name: "Filtrar, 1 ativo" })).toBeInTheDocument();
  });
});
