import { screen, waitFor, within } from "@testing-library/react";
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
