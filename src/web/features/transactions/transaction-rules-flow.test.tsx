import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { category } from "../../../../test/web/categories-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderApp } from "../../../../test/web/render-app";
import { preview, rule } from "../../../../test/web/rules-fixtures";
import { transaction } from "../../../../test/web/transactions-fixtures";
import { stubMobileViewport } from "../../../../test/web/viewport";
import type { Transaction } from "./lib/transactions";

let api: ReturnType<typeof fakeApi>;

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

const market = category();
const leisure = category({ id: "category-2", name: "Lazer", color: "purple" });
const store = "Loja Exemplo Centro";

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 0, 20, 12));
  api = fakeApi();
  api.categories = [market, leisure];
  api.rules = [
    rule({ id: "rule-center", text: "exemplo centro", categoryId: "category-2" }),
    rule({ id: "rule-store", text: "loja", categoryId: null, ignoredReason: "passed_on" }),
    rule({ id: "rule-bakery", text: "padaria" }),
    rule({ id: "rule-butcher", text: "açougue" }),
    rule({ id: "rule-cinema", text: "cinema", categoryId: "category-2" }),
    rule({ id: "rule-loan", text: "vaquinha", categoryId: null, ignoredReason: "passed_on" }),
  ];
  api.matchingIds = ["rule-center", "rule-store"];
  api.preview = preview({ matches: true, found: 3, changes: 2 });
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
  delete (Element.prototype as Partial<Element>).getAnimations;
});

// jsdom closes a panel at once. A browser animates it, so the list changes before the focus is given back.
function animateClosing() {
  Element.prototype.getAnimations = () => [
    {
      effect: { getTiming: () => ({ duration: 50, iterations: 1 }) },
      finished: new Promise((done) => setTimeout(done, 50)),
    } as unknown as Animation,
  ];
}

const dialog = (name: string) => screen.findByRole("dialog", { name });
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
const gone = (name: string) =>
  waitFor(() => expect(screen.queryByRole("dialog", { name })).not.toBeInTheDocument());
const writes = () =>
  api.requests.filter(
    ({ method, path }) =>
      method !== "GET" && !["/api/rules/preview", "/api/transactions/search"].includes(path),
  );
const previews = () => api.requests.filter(({ path }) => path === "/api/rules/preview");

const matchingList = () =>
  within(screen.getByRole("region", { name: "Regras que encontram este lançamento" }));
const queryMatchingList = () =>
  screen.queryByRole("region", { name: "Regras que encontram este lançamento" });
const rowsOfMatching = () =>
  matchingList()
    .getAllByRole("listitem")
    .map((row) => row.textContent);
const others = (name: string) => screen.getByRole("button", { name });
const queryOthers = () => screen.queryByRole("button", { name: /^(Outras regras|Regras) / });
const categoryField = () => screen.getByRole("combobox", { name: "Categoria" });
const nameField = () => screen.getByRole("textbox", { name: "Descrição" });

async function choose(user: UserEvent, panel: HTMLElement, field: string, option: string) {
  await user.click(within(panel).getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
}

async function openPanel(stored: Partial<Transaction> = {}) {
  api.transactions = [transaction({ description: store, ...stored })];
  const user = renderApp("/transactions");
  await user.click(await screen.findByRole("button", { name: new RegExp(store) }));
  const panel = await dialog(store);
  return { user, panel };
}

async function openRule(user: UserEvent, text: string) {
  await user.click(await screen.findByRole("button", { name: text }));
  return dialog(text);
}

// What applying a rule does in the API, which the fake one does not know.
function applyGives(changes: Partial<Transaction>) {
  api.respond("PUT /api/rules/rule-center", () => {
    api.transactions = api.transactions.map((item) => ({ ...item, ...changes }));
    return new Response(null, { status: 204 });
  });
}

async function applyRule(user: UserEvent) {
  const panel = await openRule(user, "exemplo centro");
  await user.click(await within(panel).findByRole("checkbox", { name: /^Aplicar/ }));
  await user.click(within(panel).getByRole("button", { name: "Salvar" }));
  await gone("exemplo centro");
}

const given = { categoryId: null, ignoredReason: "other" } as const;

describe("the rules in the panel of a transaction", () => {
  it("lists those that find it in the order they win, telling which one does", async () => {
    await openPanel();

    await screen.findByRole("region", { name: "Regras que encontram este lançamento" });

    expect(rowsOfMatching()).toEqual(["exemplo centroLazerPrevalece", "lojaNão contar, repasse"]);
    expect(
      screen.getByText("Quando mais de uma serve, vale a de texto mais longo."),
    ).toBeInTheDocument();
  });

  it("marks none as winning when there is only one", async () => {
    api.matchingIds = ["rule-store"];

    await openPanel();
    await screen.findByRole("region", { name: "Regras que encontram este lançamento" });

    expect(rowsOfMatching()).toEqual(["lojaNão contar, repasse"]);
    expect(screen.queryByText(/texto mais longo/)).not.toBeInTheDocument();
  });

  it("marks none while the one that wins is not in the list of the rules", async () => {
    api.matchingIds = ["rule-unknown", "rule-center", "rule-store"];

    await openPanel();
    await screen.findByRole("region", { name: "Regras que encontram este lançamento" });

    expect(rowsOfMatching()).toEqual(["exemplo centroLazer", "lojaNão contar, repasse"]);
    expect(screen.queryByText(/texto mais longo/)).not.toBeInTheDocument();
  });

  it("lists a rule made elsewhere since the transaction was last opened", async () => {
    const { user } = await openPanel();
    await screen.findByRole("region", { name: "Regras que encontram este lançamento" });
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await closed();
    api.rules = [...api.rules, rule({ id: "rule-new", text: "loja exemplo centro" })];
    api.matchingIds = ["rule-new", ...api.matchingIds];

    await user.click(screen.getByRole("button", { name: store }));
    await dialog(store);

    await waitFor(() => expect(rowsOfMatching()[0]).toBe("loja exemplo centroMercadoPrevalece"));
  });

  it("keeps the other rules of the category folded, without those already listed", async () => {
    const { user } = await openPanel({ categoryId: "category-1" });

    const toggle = await screen.findByRole("button", { name: "Outras regras de Mercado (2)" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "padaria" })).not.toBeInTheDocument();
    await user.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "padaria" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "açougue" })).toBeInTheDocument();

    await choose(user, screen.getByRole("dialog"), "Categoria", "Lazer");

    expect(others("Outras regras de Lazer (1)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "cinema" })).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it("lists the rules of the reason when the transaction does not count", async () => {
    api.matchingIds = [];
    const { user, panel } = await openPanel({ categoryId: "category-1" });
    await screen.findByRole("button", { name: "Regras de Mercado (2)" });
    expect(queryMatchingList()).not.toBeInTheDocument();

    await user.click(screen.getByRole("switch", { name: "Contar nos totais" }));
    expect(queryOthers()).not.toBeInTheDocument();
    await choose(user, panel, "Motivo", "Repasse");

    await user.click(others("Regras com o motivo Repasse (2)"));
    expect(screen.getByRole("button", { name: "vaquinha" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "padaria" })).not.toBeInTheDocument();
  });

  it("has nothing about rules when none is of this transaction or of what is chosen", async () => {
    api.matchingIds = [];
    await openPanel();

    await waitFor(() =>
      expect(screen.queryByText("Carregando as regras…")).not.toBeInTheDocument(),
    );

    expect(queryMatchingList()).not.toBeInTheDocument();
    expect(queryOthers()).not.toBeInTheDocument();
  });

  it("lets the transaction be corrected while the rules load", async () => {
    api.respond("GET /api/rules", () => new Promise<Response>(() => {}));
    const { user, panel } = await openPanel();
    expect(screen.getByText("Carregando as regras…")).toBeInTheDocument();

    await choose(user, panel, "Categoria", "Lazer");
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    await closed();
    expect(writes().map(({ path }) => path)).toEqual([
      "/api/transactions/transaction-1/correction",
    ]);
  });

  it("tells that the rules did not load, and tries again", async () => {
    api.fail("GET /api/rules/matching/transaction-1", 400);
    const { user } = await openPanel();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar as regras.",
    );
    expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled();

    api.responses.clear();
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

    await screen.findByRole("region", { name: "Regras que encontram este lançamento" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not tell of a failure while it still has the rules it loaded before", async () => {
    const { user, panel } = await openPanel();
    await screen.findByRole("region", { name: "Regras que encontram este lançamento" });
    api.fail("GET /api/rules", 400);
    await choose(user, panel, "Categoria", "Lazer");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await closed();
    api.respond("GET /api/rules/matching/transaction-1", () => new Promise<Response>(() => {}));

    await user.click(screen.getByRole("button", { name: store }));
    await dialog(store);

    await expect(screen.findByRole("alert", {}, { timeout: 200 })).rejects.toThrow();
    expect(screen.getByText("Carregando as regras…")).toBeInTheDocument();
  });

  it("does not show what it had the last time it was opened", async () => {
    const { user } = await openPanel({ categoryId: "category-1" });
    await screen.findByRole("region", { name: "Regras que encontram este lançamento" });
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await closed();
    api.respond("GET /api/rules/matching/transaction-1", () => new Promise<Response>(() => {}));

    await user.click(screen.getByRole("button", { name: store }));
    await dialog(store);

    expect(queryMatchingList()).not.toBeInTheDocument();
    expect(screen.getByText("Carregando as regras…")).toBeInTheDocument();
  });

  it("is also in the panel opened from the overview", async () => {
    api.transactions = [transaction({ description: store, categoryId: "category-1" })];
    const user = renderApp("/");
    await user.click(await screen.findByRole("button", { name: /^Mercado/ }));
    await user.click(await screen.findByRole("button", { name: new RegExp(store) }));

    expect(
      await screen.findByRole("region", { name: "Regras que encontram este lançamento" }),
    ).toBeInTheDocument();
  });
});

describe("a rule opened over the transaction", () => {
  it("saves only itself, and keeps what was typed below", async () => {
    const { user } = await openPanel();
    await user.type(nameField(), "Presente");

    const panel = await openRule(user, "exemplo centro");
    const text = within(panel).getByRole("textbox", { name: "Quando a descrição contém" });
    await user.clear(text);
    await user.type(text, "centro{Enter}");

    await gone("exemplo centro");
    expect(await dialog(store)).toBeInTheDocument();
    expect(nameField()).toHaveValue("Presente");
    expect(await screen.findByRole("button", { name: "centro" })).toBeInTheDocument();
    expect(writes()).toEqual([
      {
        method: "PUT",
        path: "/api/rules/rule-center",
        body: { text: "centro", apply: false, categoryId: "category-2" },
      },
    ]);
  });

  it("closes alone with Escape", async () => {
    const { user } = await openPanel();
    await openRule(user, "loja");

    await user.keyboard("{Escape}");

    await gone("loja");
    expect(await dialog(store)).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it("can be deleted there", async () => {
    animateClosing();
    const { user } = await openPanel();
    const panel = await openRule(user, "loja");

    await user.click(within(panel).getByRole("button", { name: "Excluir" }));
    await user.click(await screen.findByRole("button", { name: "Excluir regra" }));

    await gone("loja");
    const transactionPanel = await dialog(store);
    await waitFor(() => expect(rowsOfMatching()).toEqual(["exemplo centroLazer"]));
    // Its row is gone, and the focus must not fall behind the panel.
    await waitFor(() =>
      expect(transactionPanel).toContainElement(document.activeElement as HTMLElement),
    );
    expect(writes()).toEqual([
      { method: "DELETE", path: "/api/rules/rule-store", body: undefined },
    ]);
  });

  it("keeps the focus on something of the panel when the only rule listed is deleted", async () => {
    api.matchingIds = ["rule-store"];
    animateClosing();
    const { user } = await openPanel();
    const panel = await openRule(user, "loja");

    await user.click(within(panel).getByRole("button", { name: "Excluir" }));
    await user.click(await screen.findByRole("button", { name: "Excluir regra" }));

    await gone("loja");
    const transactionPanel = await dialog(store);
    await waitFor(() =>
      expect(transactionPanel).toContainElement(document.activeElement as HTMLElement),
    );
    expect(document.activeElement).toHaveTextContent("Nenhuma regra para este lançamento.");
  });

  it("creates a category for itself, not for the transaction", async () => {
    const { user } = await openPanel({ categoryId: "category-1" });
    const panel = await openRule(user, "exemplo centro");

    await choose(user, panel, "Categoria", "Criar categoria");
    const categoryPanel = await dialog("Nova categoria");
    await user.type(within(categoryPanel).getByRole("textbox", { name: "Nome" }), "Viagem{Enter}");

    await gone("Nova categoria");
    expect(within(panel).getByRole("combobox", { name: "Categoria" })).toHaveTextContent("Viagem");
    expect(writes().map(({ method, path }) => `${method} ${path}`)).toEqual([
      "POST /api/categories",
    ]);
    await user.click(within(panel).getByRole("button", { name: "Cancelar" }));
    await gone("exemplo centro");
    expect(categoryField()).toHaveTextContent("Mercado");
  });

  it("does not make the save of a rule made from the transaction wait for the rules", async () => {
    const { user } = await openPanel({ categoryId: "category-1" });
    await screen.findByRole("region", { name: "Regras que encontram este lançamento" });
    api.respond("GET /api/rules", () => new Promise<Response>(() => {}));
    await user.click(screen.getByRole("checkbox", { name: /^Criar uma regra/ }));
    await screen.findByText("Encontra este lançamento e mais 2.");

    await user.click(screen.getByRole("button", { name: "Salvar" }));

    await closed();
    expect(writes().map(({ path }) => path)).toEqual(["/api/rules"]);
  });

  it("asks again what a rule being made from the transaction finds", async () => {
    const { user } = await openPanel({ categoryId: "category-1" });
    await user.click(screen.getByRole("checkbox", { name: /^Criar uma regra/ }));
    await screen.findByText("Encontra este lançamento e mais 2.");
    const before = previews().length;
    const panel = await openRule(user, "loja");

    api.preview = preview({ matches: true, found: 1, changes: 0 });
    await user.click(within(panel).getByRole("button", { name: "Cancelar" }));

    expect(await screen.findByText("Encontra só este lançamento.")).toBeInTheDocument();
    expect(previews().length).toBeGreaterThan(before);
  });
});

describe("a rule applied over the open transaction", () => {
  it("shows its result, and saving without a change still saves nothing", async () => {
    applyGives(given);
    const { user } = await openPanel({ categoryId: "category-1" });

    await applyRule(user);

    expect(screen.getByRole("switch", { name: "Contar nos totais" })).not.toBeChecked();
    expect(screen.getByRole("combobox", { name: "Motivo" })).toHaveTextContent("Outro");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await closed();
    expect(writes().map(({ path }) => path)).toEqual(["/api/rules/rule-center"]);
  });

  it("keeps what was typed, and saves only that", async () => {
    applyGives({ categoryId: "category-2" });
    const { user } = await openPanel({ categoryId: "category-1" });
    await user.type(nameField(), "Presente");

    await applyRule(user);

    expect(nameField()).toHaveValue("Presente");
    expect(categoryField()).toHaveTextContent("Lazer");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await closed();
    expect(writes().map(({ path }) => path)).toEqual([
      "/api/rules/rule-center",
      "/api/transactions/transaction-1/description",
    ]);
  });

  it("does not replace the category chosen in the panel", async () => {
    applyGives(given);
    const { user, panel } = await openPanel({ categoryId: "category-1" });
    await choose(user, panel, "Categoria", "Lazer");

    await applyRule(user);

    expect(categoryField()).toHaveTextContent("Lazer");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await closed();
    expect(writes().at(-1)).toMatchObject({
      path: "/api/transactions/transaction-1/correction",
      body: { categoryId: "category-2" },
    });
  });

  it("replaces a category that was changed and then changed back", async () => {
    applyGives(given);
    const { user, panel } = await openPanel({ categoryId: "category-1" });
    await choose(user, panel, "Categoria", "Lazer");
    await choose(user, panel, "Categoria", "Mercado");

    await applyRule(user);

    expect(screen.getByRole("combobox", { name: "Motivo" })).toHaveTextContent("Outro");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await closed();
    expect(writes().map(({ path }) => path)).toEqual(["/api/rules/rule-center"]);
  });
});

describe("on mobile", () => {
  it("opens the rule over the transaction", async () => {
    stubMobileViewport();
    const { user } = await openPanel();

    const panel = await openRule(user, "loja");
    await user.click(within(panel).getByRole("button", { name: "Cancelar" }));

    await gone("loja");
    expect(await dialog(store)).toBeInTheDocument();
  });
});
