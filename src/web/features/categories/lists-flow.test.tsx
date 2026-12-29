import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "@/routes";
import { category } from "../../../../test/web/categories-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderRouter } from "../../../../test/web/render-app";
import { rule } from "../../../../test/web/rules-fixtures";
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
  api = fakeApi();
  api.categories = [
    category({ name: "Mercado" }),
    category({ id: "category-2", name: "Saúde", color: "teal" }),
    category({ id: "category-3", name: "Lazer", color: "purple" }),
  ];
  api.rules = [
    rule({ text: "PADARIA EXEMPLO" }),
    rule({ id: "rule-2", text: "FARMACIA EXEMPLO", categoryId: "category-2" }),
    rule({ id: "rule-3", text: "PAGAMENTO FATURA", categoryId: null, ignoredReason: "card_bill" }),
  ];
  fetchMock.mockImplementation(api.fetch);
});

async function open(address = "") {
  router = createMemoryRouter(routes, { initialEntries: [`/categories${address}`] });
  const user = renderRouter(router);
  await screen.findByRole("heading", { level: 1 });
  await waitFor(() =>
    expect(screen.queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument(),
  );
  return user;
}

const panel = () => screen.getByRole("tabpanel");
const shown = () =>
  [...panel().querySelectorAll("tbody tr, li")].map(
    (item) => item.querySelector("button")?.textContent,
  );
const searchField = (name: "Buscar categoria" | "Buscar regra") =>
  screen.getByRole("searchbox", { name });
const tab = (name: RegExp) => screen.getByRole("tab", { name });

describe.each([
  ["desktop", () => {}],
  ["mobile", stubMobileViewport],
])("search on %s", (_, arrange) => {
  beforeEach(arrange);

  it("finds categories by name, whatever the accents and case", async () => {
    const user = await open();

    await user.type(searchField("Buscar categoria"), " SAUDE ");

    expect(shown()).toEqual(["Saúde"]);
    expect(tab(/^Categorias/)).toHaveTextContent("Categorias 3");
  });

  it.each([
    ["farmácia", ["FARMACIA EXEMPLO"]],
    ["saude", ["FARMACIA EXEMPLO"]],
    ["mercado", ["PADARIA EXEMPLO"]],
    ["não contar", ["PAGAMENTO FATURA"]],
    ["pagamento de fatura", ["PAGAMENTO FATURA"]],
    ["exemplo", ["PADARIA EXEMPLO", "FARMACIA EXEMPLO"]],
  ])("finds rules by their text or result: %s", async (text, found) => {
    const user = await open("?tab=rules");

    await user.type(searchField("Buscar regra"), text);

    expect(shown()).toEqual(found);
    expect(tab(/^Regras/)).toHaveTextContent("Regras 3");
  });

  it.each([
    ["", "Buscar categoria", "Nenhuma categoria encontrada", 3],
    ["?tab=rules", "Buscar regra", "Nenhuma regra encontrada", 3],
  ] as const)(
    "says when nothing is found, and clears it: %s",
    async (address, field, title, all) => {
      const user = await open(address);

      await user.type(searchField(field), "nada disso");

      expect(within(panel()).getByRole("heading", { level: 2 })).toHaveTextContent(title);
      expect(within(panel()).getByText("Nada combina com a sua busca.")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Limpar busca" }));

      expect(searchField(field)).toHaveValue("");
      expect(shown()).toHaveLength(all);
    },
  );
});

describe("sorting on desktop", () => {
  const header = (name: string) => screen.getByRole("columnheader", { name });
  const sortBy = (name: string) => screen.getByRole("button", { name });
  const inListOrder = ["Mercado", "Ônibus", "água", "Pets"];

  beforeEach(() => {
    api.categories = [
      category({ name: "Mercado", transactionCount: 5 }),
      category({ id: "category-2", name: "Ônibus", transactionCount: 9 }),
      category({ id: "category-3", name: "água", transactionCount: 5 }),
      category({ id: "category-4", name: "Pets", transactionCount: 0 }),
    ];
  });

  it("sorts, inverts and goes back to the order of the list", async () => {
    const user = await open();
    expect(header("Categoria")).not.toHaveAttribute("aria-sort");

    await user.click(sortBy("Categoria"));
    expect(shown()).toEqual(["água", "Mercado", "Ônibus", "Pets"]);
    expect(header("Categoria")).toHaveAttribute("aria-sort", "ascending");
    expect(router.state.location.search).toBe("?sort=name&order=asc");

    await user.click(sortBy("Categoria"));
    expect(shown()).toEqual(["Pets", "Ônibus", "Mercado", "água"]);
    expect(header("Categoria")).toHaveAttribute("aria-sort", "descending");

    await user.click(sortBy("Categoria"));
    expect(shown()).toEqual(inListOrder);
    expect(header("Categoria")).not.toHaveAttribute("aria-sort");
    expect(router.state.location.search).toBe("");
  });

  it("puts the highest number first, and keeps the order of the list on a tie", async () => {
    const user = await open();

    await user.click(sortBy("Lançamentos"));
    expect(shown()).toEqual(["Ônibus", "Mercado", "água", "Pets"]);
    expect(header("Lançamentos")).toHaveAttribute("aria-sort", "descending");

    await user.click(sortBy("Lançamentos"));
    expect(shown()).toEqual(["Pets", "Mercado", "água", "Ônibus"]);
    expect(header("Lançamentos")).toHaveAttribute("aria-sort", "ascending");
  });

  it.each([
    [
      "Quando a descrição contém",
      ["FARMACIA EXEMPLO", "PADARIA EXEMPLO", "PAGAMENTO FATURA"],
      ["PAGAMENTO FATURA", "PADARIA EXEMPLO", "FARMACIA EXEMPLO"],
    ],
    [
      "Resultado",
      ["PADARIA EXEMPLO", "PAGAMENTO FATURA", "FARMACIA EXEMPLO"],
      ["FARMACIA EXEMPLO", "PAGAMENTO FATURA", "PADARIA EXEMPLO"],
    ],
  ])("sorts the rules by %s", async (column, ascending, descending) => {
    const user = await open("?tab=rules");

    await user.click(sortBy(column));
    expect(shown()).toEqual(ascending);

    await user.click(sortBy(column));
    expect(shown()).toEqual(descending);
  });

  it("keeps the rules without a reason last, both ways", async () => {
    api.rules = [
      ...api.rules,
      rule({ id: "rule-4", text: "PIX EXEMPLO", categoryId: null, ignoredReason: "returned" }),
    ];
    const user = await open("?tab=rules");
    const withoutReason = ["PADARIA EXEMPLO", "FARMACIA EXEMPLO"];

    await user.click(sortBy("Motivo"));
    expect(shown()).toEqual(["PIX EXEMPLO", "PAGAMENTO FATURA", ...withoutReason]);

    await user.click(sortBy("Motivo"));
    expect(shown()).toEqual(["PAGAMENTO FATURA", "PIX EXEMPLO", ...withoutReason]);
  });

  it("sorts what the search finds", async () => {
    const user = await open("?tab=rules&sort=text&order=desc");

    await user.type(searchField("Buscar regra"), "exemplo");

    expect(shown()).toEqual(["PADARIA EXEMPLO", "FARMACIA EXEMPLO"]);
  });

  it("is read from the address, and dropped by changing the tab", async () => {
    const user = await open("?sort=name&order=desc");
    expect(shown()).toEqual(["Pets", "Ônibus", "Mercado", "água"]);

    await user.click(tab(/^Regras/));

    expect(router.state.location.search).toBe("?tab=rules");
    expect(header("Quando a descrição contém")).not.toHaveAttribute("aria-sort");
  });

  it.each([
    "?sort=color&order=asc",
    "?sort=toString&order=asc",
    "?sort=name&order=up",
    "?sort=name",
  ])("ignores what makes no sense in the address: %s", async (address) => {
    await open(address);

    expect(shown()).toEqual(inListOrder);
  });
});

describe("sorting on mobile", () => {
  beforeEach(stubMobileViewport);

  const order = () => screen.getByRole("combobox", { name: "Ordenar" });
  async function choose(user: UserEvent, option: string) {
    await user.click(order());
    await user.click(await screen.findByRole("option", { name: option }));
  }
  const options = async (user: UserEvent) => {
    await user.click(order());
    return (await screen.findAllByRole("option")).map((option) => option.textContent);
  };

  it("offers the same orders as the headers of the categories", async () => {
    const user = await open();
    expect(order()).toHaveTextContent("Ordem padrão");

    expect(await options(user)).toEqual([
      "Ordem padrão",
      "Nome: A a Z",
      "Nome: Z a A",
      "Mais lançamentos",
      "Menos lançamentos",
    ]);
  });

  it("offers the same orders as the headers of the rules", async () => {
    const user = await open("?tab=rules");

    expect(await options(user)).toEqual([
      "Ordem padrão",
      "Texto: A a Z",
      "Texto: Z a A",
      "Resultado: A a Z",
      "Resultado: Z a A",
      "Motivo: A a Z",
      "Motivo: Z a A",
      "Mais lançamentos",
      "Menos lançamentos",
    ]);
  });

  it("sorts, and goes back to the order of the list", async () => {
    const user = await open("?tab=rules");

    await choose(user, "Texto: A a Z");
    expect(shown()).toEqual(["FARMACIA EXEMPLO", "PADARIA EXEMPLO", "PAGAMENTO FATURA"]);
    expect(order()).toHaveTextContent("Texto: A a Z");
    expect(router.state.location.search).toBe("?tab=rules&sort=text&order=asc");

    await choose(user, "Ordem padrão");
    expect(shown()).toEqual(["PADARIA EXEMPLO", "FARMACIA EXEMPLO", "PAGAMENTO FATURA"]);
    expect(router.state.location.search).toBe("?tab=rules");
  });
});

describe("the text of the search", () => {
  it("stays out of the address, of the storage of the browser and of the requests", async () => {
    const user = await open("?tab=rules");

    await user.type(searchField("Buscar regra"), "padaria");

    expect(router.state.location.search).toBe("?tab=rules");
    expect(JSON.stringify({ ...localStorage })).not.toContain("padaria");
    expect(JSON.stringify(api.requests)).not.toContain("padaria");
  });

  it("is gone after changing the tab", async () => {
    const user = await open();
    await user.type(searchField("Buscar categoria"), "lazer");

    await user.click(tab(/^Regras/));
    expect(searchField("Buscar regra")).toHaveValue("");
    expect(shown()).toHaveLength(3);

    await user.click(tab(/^Categorias/));
    expect(searchField("Buscar categoria")).toHaveValue("");
    expect(shown()).toHaveLength(3);
  });
});
