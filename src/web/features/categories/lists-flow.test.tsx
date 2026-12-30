import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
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

  it("finds a text whatever its spaces", async () => {
    api.rules = [rule({ text: "LOJA  EXEMPLO" }), rule({ id: "rule-2", text: "POSTO EXEMPLO" })];
    const user = await open("?tab=rules");

    await user.type(searchField("Buscar regra"), "loja exemplo");
    expect(shown()).toHaveLength(1);

    await user.clear(searchField("Buscar regra"));
    await user.type(searchField("Buscar regra"), "posto   exemplo");
    expect(shown()).toEqual(["POSTO EXEMPLO"]);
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
      expect(searchField(field)).toHaveFocus();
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

  it("compares the numbers in a text as numbers", async () => {
    api.categories = [
      category({ name: "Casa 10" }),
      category({ id: "category-2", name: "Casa 2" }),
    ];
    const user = await open();

    await user.click(sortBy("Categoria"));

    expect(shown()).toEqual(["Casa 2", "Casa 10"]);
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

  it.each([
    ["", "Buscar categoria"],
    ["?tab=rules", "Buscar regra"],
  ] as const)("has its button in the toolbar of the search, at %j", async (address, name) => {
    await open(address);

    const toolbar = within(searchField(name).closest("search") as HTMLElement);
    expect(toolbar.getByRole("combobox", { name: "Ordenar" })).toBeInTheDocument();
  });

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

const range = () => within(panel()).getByText(/^\d+ a \d+ de \d+/).textContent;
const next = () => screen.getByRole("button", { name: "Próxima página" });
const previous = () => screen.getByRole("button", { name: "Página anterior" });
const sizeSelect = () => screen.getByRole("combobox", { name: "Itens por página" });
async function chooseSize(user: UserEvent, size: number) {
  await user.click(sizeSelect());
  await user.click(await screen.findByRole("option", { name: `${size} por página` }));
}
const manyRules = (count: number, text = "LOJA", first = 1) =>
  Array.from({ length: count }, (_, index) =>
    rule({ id: `${text}-${first + index}`, text: `${text} ${first + index}` }),
  );
const manyCategories = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    category({ id: `category-${index + 1}`, name: `Categoria ${index + 1}` }),
  );
const address = () => router.state.location.search;

describe.each([
  ["desktop", () => {}],
  ["mobile", stubMobileViewport],
])("pagination on %s", (_, arrange) => {
  beforeEach(() => {
    arrange();
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    api.categories = manyCategories(64);
    api.rules = manyRules(64);
  });

  it.each([
    ["", "categorias", "Categoria"],
    ["?tab=rules", "regras", "LOJA"],
  ])("goes through the pages: %s", async (initial, noun, name) => {
    const user = await open(initial);
    expect(range()).toBe(`1 a 25 de 64 ${noun}`);
    expect(shown()).toHaveLength(25);
    expect(previous()).toBeDisabled();

    await user.click(next());
    expect(shown()[0]).toBe(`${name} 26`);
    expect(new URLSearchParams(address()).get("page")).toBe("2");
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0 });

    await user.click(next());
    expect(range()).toBe(`51 a 64 de 64 ${noun}`);
    expect(next()).toBeDisabled();

    await user.click(previous());
    await user.click(previous());
    expect(shown()[0]).toBe(`${name} 1`);
    expect(new URLSearchParams(address()).has("page")).toBe(false);
  });

  it("has the chosen size, from the first page, in both tabs and the next time", async () => {
    const user = await open("?tab=rules&page=3");
    expect(sizeSelect()).toHaveTextContent("25 por página");

    await chooseSize(user, 50);

    expect(range()).toBe("1 a 50 de 64 regras");
    expect(shown()).toHaveLength(50);
    expect(address()).toBe("?tab=rules");
    expect(localStorage.getItem("pageSize")).toBe("50");

    await user.click(tab(/^Categorias/));
    expect(range()).toBe("1 a 50 de 64 categorias");

    cleanup();
    await open("?tab=rules");
    expect(range()).toBe("1 a 50 de 64 regras");
  });

  it("goes back to the first page when the search changes", async () => {
    api.rules = [...manyRules(40), ...manyRules(24, "PADARIA")];
    const user = await open("?tab=rules&page=3");

    await user.type(searchField("Buscar regra"), "loja");

    await waitFor(() => expect(address()).toBe("?tab=rules"));
    expect(range()).toBe("1 a 25 de 40 regras");

    await user.click(next());
    await user.clear(searchField("Buscar regra"));

    await waitFor(() => expect(address()).toBe("?tab=rules"));
    expect(range()).toBe("1 a 25 de 64 regras");
  });
});

describe("pagination", () => {
  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    api.rules = manyRules(120);
  });

  it("goes back to the first page when a larger size still has several", async () => {
    const user = await open("?tab=rules&page=5");

    await chooseSize(user, 50);

    await waitFor(() => expect(address()).toBe("?tab=rules"));
    expect(range()).toBe("1 a 50 de 120 regras");
  });

  it("goes back to the first page when the sort changes", async () => {
    const user = await open("?tab=rules&page=2");

    await user.click(screen.getByRole("button", { name: "Quando a descrição contém" }));

    expect(address()).toBe("?tab=rules&sort=text&order=asc");
    expect(range()).toBe("1 a 25 de 120 regras");
  });

  it("goes to the last page when the address is past it", async () => {
    await open("?tab=rules&page=9");

    expect(range()).toBe("101 a 120 de 120 regras");
    await waitFor(() => expect(address()).toBe("?tab=rules&page=5"));
  });

  it.each(["?tab=rules&page=0", "?tab=rules&page=-1", "?tab=rules&page=1.5", "?tab=rules&page=x"])(
    "ignores what makes no sense in the address: %s",
    async (initial) => {
      await open(initial);

      expect(range()).toBe("1 a 25 de 120 regras");
    },
  );

  it.each(["", "?tab=rules"])(
    "goes to the page before when the last one empties: %s",
    async (initial) => {
      api.categories = manyCategories(26);
      api.rules = manyRules(26);
      const user = await open(initial);
      await user.click(next());

      await user.click(within(panel()).getByRole("button", { name: / 26$/ }));
      await user.click(await screen.findByRole("button", { name: "Excluir" }));
      await user.click(
        await screen.findByRole("button", { name: initial ? "Excluir regra" : "Excluir" }),
      );

      await waitFor(() => expect(range()).toMatch(/^1 a 25 de 25 /));
      await waitFor(() => expect(new URLSearchParams(address()).has("page")).toBe(false));
    },
  );

  it("drops from the address a page that the search no longer has after an edit", async () => {
    api.rules = manyRules(26);
    const user = await open("?tab=rules");
    await user.type(searchField("Buscar regra"), "loja");
    await user.click(next());

    await user.click(within(panel()).getByRole("button", { name: "LOJA 26" }));
    const text = await screen.findByRole("textbox", { name: "Quando a descrição contém" });
    await user.clear(text);
    await user.type(text, "PADARIA");
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(address()).toBe("?tab=rules"));
    expect(range()).toBe("1 a 25 de 25 regras");
  });

  it("corrects the address of a page reached by going back", async () => {
    const user = await open("?tab=rules");
    await user.click(next());
    await user.click(next());
    await user.type(searchField("Buscar regra"), "loja 64");

    await act(() => router.navigate(-1));

    await waitFor(() => expect(address()).toBe("?tab=rules"));
    expect(shown()).toEqual(["LOJA 64"]);
  });

  it("stays on the page when what was typed does not change the search", async () => {
    const user = await open("?tab=rules");
    await user.type(searchField("Buscar regra"), "loja");
    await user.click(next());

    await user.type(searchField("Buscar regra"), " ");

    expect(address()).toBe("?tab=rules&page=2");
    expect(range()).toBe("26 a 50 de 120 regras");
  });

  it.each(["10", "abc", ""])("has 25 when what was stored is not a size: %s", async (stored) => {
    localStorage.setItem("pageSize", stored);

    await open("?tab=rules");

    expect(range()).toBe("1 a 25 de 120 regras");
  });

  it("can still choose a size when the storage of the browser is blocked", async () => {
    const blocked = () => {
      throw new DOMException("Blocked", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    const user = await open("?tab=rules");

    await chooseSize(user, 100);

    expect(range()).toBe("1 a 100 de 120 regras");
  });

  it("has none when the search finds nothing", async () => {
    const user = await open("?tab=rules");

    await user.type(searchField("Buscar regra"), "nada disso");

    expect(screen.queryByRole("navigation", { name: "Paginação" })).not.toBeInTheDocument();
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
