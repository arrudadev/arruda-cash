import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "@/routes";
import { category } from "../../../../test/web/categories-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderRouter } from "../../../../test/web/render-app";
import { transaction } from "../../../../test/web/transactions-fixtures";
import { stubMobileViewport } from "../../../../test/web/viewport";

let api: ReturnType<typeof fakeApi>;

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 0, 20, 12));
  api = fakeApi();
  api.categories = [category(), category({ id: "home", name: "Moradia", commitment: true })];
  api.transactions = [
    transaction({ id: "1", description: "Padaria", categoryId: "category-1" }),
    transaction({ id: "2", description: "Aluguel", categoryId: "home" }),
    transaction({ id: "3", description: "Geladeira", installment: { number: 1, total: 3 } }),
  ];
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
});

let router: ReturnType<typeof createMemoryRouter>;

const main = () => within(screen.getByRole("main"));
const listed = () =>
  main()
    .queryAllByRole("button", { name: /^(Padaria|Aluguel|Geladeira)$/ })
    .map((button) => button.textContent);
const shows = (...descriptions: string[]) => waitFor(() => expect(listed()).toEqual(descriptions));
const searches = () =>
  api.requests.filter(({ path }) => path === "/api/transactions/search").map(({ body }) => body);
const filter = () => screen.getByRole("combobox", { name: "Tipo" });

async function open(address = "") {
  router = createMemoryRouter(routes, { initialEntries: [`/transactions${address}`] });
  const user = renderRouter(router);
  await screen.findByRole("tab", { name: /^Gastos/ });
  await waitFor(() =>
    expect(screen.queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument(),
  );
  return user;
}

async function choose(user: UserEvent, option: string) {
  await user.click(filter());
  await user.click(await screen.findByRole("option", { name: option }));
}

describe("filter by type", () => {
  it.each([
    ["Dia a dia", "everyday", ["Padaria"]],
    ["Compromissos", "commitments", ["Aluguel", "Geladeira"]],
    ["Só parcelas", "installments", ["Geladeira"]],
    ["Sem parcelas", "no_installments", ["Padaria", "Aluguel"]],
  ])("lists %s, by an enum in the address", async (label, type, expected) => {
    const user = await open();
    expect(filter()).toHaveTextContent("Tudo");

    await choose(user, label);

    await shows(...expected);
    expect(filter()).toHaveTextContent(label);
    expect(router.state.location.search).toBe(`?type=${type}`);
    expect(searches().at(-1)).toMatchObject({ type });
  });

  it("goes back to everything, and joins the category", async () => {
    const user = await open("?type=commitments&category=home");
    await shows("Aluguel");

    await choose(user, "Tudo");

    await waitFor(() => expect(router.state.location.search).toBe("?category=home"));
    expect(searches().at(-1)).not.toHaveProperty("type");
  });

  it("ignores a type that does not exist in the address", async () => {
    await open("?type=fixed");

    await shows("Padaria", "Aluguel", "Geladeira");
    expect(searches().at(-1)).not.toHaveProperty("type");
    expect(filter()).toHaveTextContent("Tudo");
  });

  it("is not in the tab of the ignored, and comes back in the others", async () => {
    api.transactions = [
      ...api.transactions,
      transaction({ id: "4", description: "Padaria", ignoredReason: "other" }),
    ];
    const user = await open("?type=installments");
    await shows("Geladeira");

    await user.click(main().getByRole("tab", { name: "Ignorados 1" }));

    await shows("Padaria");
    expect(screen.queryByRole("combobox", { name: "Tipo" })).not.toBeInTheDocument();

    await user.click(main().getByRole("tab", { name: /^Gastos/ }));
    await shows("Geladeira");
    expect(filter()).toHaveTextContent("Só parcelas");
  });

  it.each([
    ["everyday", "Nenhum lançamento do dia a dia"],
    ["commitments", "Nenhum lançamento de compromisso"],
    ["installments", "Nenhuma parcela"],
    ["no_installments", "Nenhum lançamento sem parcelas"],
    ["installments&category=category-1", "Nenhum lançamento com esses filtros"],
  ])("says that there is nothing with %s", async (query, title) => {
    api.transactions = [transaction({ description: "Padaria", ignoredReason: "other" })];
    const user = await open(`?type=${query}`);

    expect(await screen.findByText(title)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));

    await waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("is in the drawer on mobile, counted in its button and cleared with the others", async () => {
    stubMobileViewport();
    const user = await open();

    await user.click(main().getByRole("button", { name: "Filtrar" }));
    const drawer = within(await screen.findByRole("dialog", { name: "Filtrar lançamentos" }));
    await choose(user, "Dia a dia");

    await user.click(await drawer.findByRole("button", { name: "Ver 1 lançamento" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await shows("Padaria");

    await user.click(main().getByRole("button", { name: "Filtrar, 1 ativo" }));
    await user.click(await screen.findByRole("button", { name: "Limpar filtros" }));

    await waitFor(() => expect(router.state.location.search).toBe(""));
  });
});
