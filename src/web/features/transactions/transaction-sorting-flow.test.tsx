import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "@/routes";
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
  api.transactions = [
    transaction({ id: "1", description: "Mercado", amountCents: -5000, date: "2026-01-15" }),
    transaction({ id: "2", description: "Padaria", amountCents: -1000, date: "2026-01-14" }),
    transaction({ id: "3", description: "Farmácia", amountCents: -9000, date: "2026-01-13" }),
  ];
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
});

const loaded = () =>
  waitFor(() => {
    expect(screen.queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument();
    expect(document.querySelector("[aria-busy=true]")).not.toBeInTheDocument();
  });

async function open(address = "") {
  router = createMemoryRouter(routes, { initialEntries: [`/transactions${address}`] });
  const user = renderRouter(router);
  await screen.findByRole("heading", { level: 1 });
  await loaded();
  return user;
}

const main = () => within(screen.getByRole("main"));
const searches = () =>
  api.requests
    .filter(({ path }) => path === "/api/transactions/search")
    .map(({ body }) => body as Record<string, unknown>);
const lastSearch = () => searches().at(-1);
const address = () => router.state.location.search;
const header = (name: string) => main().getByRole("columnheader", { name });
const sortButton = (name: string) => main().getByRole("button", { name });
const descriptions = () =>
  main()
    .getAllByRole("button", { name: /^(Mercado|Padaria|Farmácia)/ })
    .map((button) => button.textContent);
const dates = () =>
  main()
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[0]?.textContent);

async function choose(user: UserEvent, field: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
}

async function openFilters(user: UserEvent) {
  await user.click(main().getByRole("button", { name: /^Filtrar/ }));
  return within(await screen.findByRole("dialog", { name: "Filtrar lançamentos" }));
}

describe("sorting the transactions on a desktop", () => {
  it("sorts on the first click, inverts on the second and goes back to the newest on the third", async () => {
    const user = await open();
    expect(header("Data")).toHaveAttribute("aria-sort", "descending");

    await user.click(sortButton("Valor"));
    await loaded();

    expect(lastSearch()).toMatchObject({ sort: { key: "amount", direction: "desc" } });
    expect(address()).toBe("?sort=amount&order=desc");
    expect(header("Valor")).toHaveAttribute("aria-sort", "descending");
    expect(descriptions()).toEqual(["Farmácia", "Mercado", "Padaria"]);

    await user.click(sortButton("Valor"));
    await loaded();

    expect(lastSearch()).toMatchObject({ sort: { key: "amount", direction: "asc" } });
    expect(header("Valor")).toHaveAttribute("aria-sort", "ascending");
    expect(descriptions()).toEqual(["Padaria", "Mercado", "Farmácia"]);

    await user.click(sortButton("Valor"));
    await loaded();

    expect(address()).toBe("");
    expect(header("Valor")).not.toHaveAttribute("aria-sort");
    expect(header("Data")).toHaveAttribute("aria-sort", "descending");
  });

  it("goes from the newest to the oldest by date and back, without an order in between", async () => {
    const user = await open();

    await user.click(sortButton("Data"));
    await loaded();

    expect(lastSearch()).toMatchObject({ sort: { key: "date", direction: "asc" } });
    expect(address()).toBe("?sort=date&order=asc");
    expect(header("Data")).toHaveAttribute("aria-sort", "ascending");

    await user.click(sortButton("Data"));
    await loaded();

    expect(address()).toBe("");
    expect(header("Data")).toHaveAttribute("aria-sort", "descending");
    expect(dates()).toEqual(["15/01", "14/01", "13/01"]);
  });

  it("goes back to the newest by date from the sort by another column", async () => {
    const user = await open("?sort=amount&order=desc");
    expect(header("Data")).not.toHaveAttribute("aria-sort");

    await user.click(sortButton("Data"));
    await loaded();

    expect(address()).toBe("");
    expect(header("Data")).toHaveAttribute("aria-sort", "descending");
    expect(header("Valor")).not.toHaveAttribute("aria-sort");
  });

  it.each([
    ["Descrição", "description"],
    ["Categoria", "category"],
    ["Conta", "account"],
  ])("sorts by %s from A to Z first", async (name, key) => {
    const user = await open();

    await user.click(sortButton(name));
    await loaded();

    expect(lastSearch()).toMatchObject({ sort: { key, direction: "asc" } });
    expect(header(name)).toHaveAttribute("aria-sort", "ascending");
  });

  it.each(["", "?sort=amount&order=desc"])(
    "has one list, with the date of each one in a column (%s)",
    async (sorted) => {
      await open(sorted);

      // The header and the body.
      expect(main().getAllByRole("rowgroup")).toHaveLength(2);
      expect(main().queryByRole("rowheader")).not.toBeInTheDocument();
      expect(dates().toSorted()).toEqual(["13/01", "14/01", "15/01"]);
    },
  );

  it("shows the year of a date that is not of this one", async () => {
    api.transactions = [transaction({ date: "2025-12-30", needsReview: true })];

    await open("?view=review&sort=description&order=asc");

    expect(main().getAllByText("30/12/2025").length).toBeGreaterThan(0);
  });

  it("keeps the list on the screen until the sorted one arrives", async () => {
    const user = await open();
    api.respond("POST /api/transactions/search", () => new Promise<Response>(() => {}));

    await user.click(sortButton("Valor"));

    expect(header("Valor")).toHaveAttribute("aria-sort", "descending");
    expect(descriptions()).toEqual(["Mercado", "Padaria", "Farmácia"]);
  });

  it("goes back to the first page when the sort changes", async () => {
    api.transactions = transactions(60);
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const user = await open("?page=3");

    await user.click(sortButton("Descrição"));
    await loaded();

    expect(lastSearch()).toMatchObject({ page: 1 });
    expect(address()).toBe("?sort=description&order=asc");
  });

  it("keeps the sort through the pages, the sizes and the filters", async () => {
    api.transactions = transactions(60);
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const user = await open("?sort=amount&order=asc");

    await user.click(main().getByRole("button", { name: "Próxima página" }));
    await loaded();
    await choose(user, "Itens por página", "50 por página");
    await loaded();
    await choose(user, "Categoria", "Sem categoria");
    await loaded();
    await user.type(main().getByRole("searchbox", { name: "Buscar na descrição" }), "Compra");
    await waitFor(() => expect(lastSearch()).toMatchObject({ text: "Compra" }));

    expect(lastSearch()).toMatchObject({
      pageSize: 50,
      category: "none",
      sort: { key: "amount", direction: "asc" },
    });
  });

  it("opens and saves a transaction, and stays sorted", async () => {
    const user = await open("?sort=amount&order=desc");

    await user.click(main().getByRole("button", { name: "Padaria" }));
    const panel = within(await screen.findByRole("dialog"));
    await user.clear(panel.getByRole("textbox", { name: "Descrição" }));
    await user.type(panel.getByRole("textbox", { name: "Descrição" }), "Padaria da esquina");
    await user.click(panel.getByRole("button", { name: "Salvar" }));

    expect(await main().findByRole("button", { name: "Padaria da esquina" })).toBeInTheDocument();
    expect(lastSearch()).toMatchObject({ sort: { key: "amount", direction: "desc" } });
    expect(address()).toBe("?sort=amount&order=desc");
  });

  it.each([
    "?sort=date&order=desc",
    "?sort=month&order=asc",
    "?sort=amount&order=up",
    "?sort=amount",
    "?order=asc",
    "?sort=toString&order=asc",
  ])("ignores %s in the address", async (typed) => {
    await open(typed);

    expect(lastSearch()).not.toHaveProperty("sort");
    expect(header("Data")).toHaveAttribute("aria-sort", "descending");
  });

  it("does not sort the ignored ones by category", async () => {
    api.transactions = [transaction({ ignoredReason: "other" })];

    await open("?view=ignored&sort=category&order=asc");

    expect(lastSearch()).not.toHaveProperty("sort");
    expect(within(header("Categoria")).queryByRole("button")).not.toBeInTheDocument();
    expect(sortButton("Descrição")).toBeInTheDocument();
  });
});

describe("sorting the transactions on a phone", () => {
  beforeEach(() => stubMobileViewport());

  async function sortIn(user: UserEvent, option: string) {
    const drawer = await openFilters(user);
    await choose(user, "Ordenar", option);
    await user.click(drawer.getByRole("button", { name: /^Ver / }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await loaded();
  }

  it("offers the orders in the filters, starting from the newest", async () => {
    const user = await open();

    await openFilters(user);
    expect(screen.getByRole("combobox", { name: "Ordenar" })).toHaveTextContent("Mais recentes");
    await user.click(screen.getByRole("combobox", { name: "Ordenar" }));

    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Mais recentes",
      "Mais antigos",
      "Descrição: A a Z",
      "Descrição: Z a A",
      "Categoria: A a Z",
      "Categoria: Z a A",
      "Conta: A a Z",
      "Conta: Z a A",
      "Maior valor",
      "Menor valor",
    ]);
  });

  it("has one list, with the date of each one under its name", async () => {
    await open();

    expect(main().getAllByRole("list")).toHaveLength(1);
    expect(main().getAllByRole("listitem")[0]).toHaveTextContent("Mercado15/01, Sem categoria");
  });

  it("sorts without counting as a filter", async () => {
    const user = await open();

    await sortIn(user, "Maior valor");

    expect(lastSearch()).toMatchObject({ sort: { key: "amount", direction: "desc" } });
    expect(main().getAllByRole("listitem")[0]).toHaveTextContent("Farmácia13/01");
    expect(main().getByRole("button", { name: "Filtrar" })).toBeInTheDocument();
    const drawer = await openFilters(user);
    expect(drawer.getByRole("button", { name: "Limpar filtros" })).toBeDisabled();
  });

  it("sorts from the oldest", async () => {
    const user = await open();

    await sortIn(user, "Mais antigos");

    expect(lastSearch()).toMatchObject({ sort: { key: "date", direction: "asc" } });
    expect(address()).toBe("?sort=date&order=asc");
  });

  it("keeps the sort when the filters are cleared", async () => {
    const user = await open("?sort=amount&order=asc&category=none");

    const drawer = await openFilters(user);
    await user.click(drawer.getByRole("button", { name: "Limpar filtros" }));
    await loaded();

    expect(address()).toBe("?sort=amount&order=asc");
  });

  it("goes back to the newest", async () => {
    const user = await open("?sort=amount&order=desc");

    await sortIn(user, "Mais recentes");

    expect(address()).toBe("");
    expect(lastSearch()).not.toHaveProperty("sort");
  });

  it("has no order by category for the ignored ones", async () => {
    api.transactions = [transaction({ ignoredReason: "other" })];
    const user = await open("?view=ignored&sort=category&order=asc");

    await openFilters(user);
    expect(screen.getByRole("combobox", { name: "Ordenar" })).toHaveTextContent("Mais recentes");
    await user.click(screen.getByRole("combobox", { name: "Ordenar" }));

    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent).join()).not.toContain("Categoria");
  });
});
