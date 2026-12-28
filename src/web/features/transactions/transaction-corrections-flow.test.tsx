import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waysToDismiss } from "../../../../test/web/accounts-screen";
import { category } from "../../../../test/web/categories-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderApp } from "../../../../test/web/render-app";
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

const leisure = category({ id: "category-2", name: "Lazer", color: "purple" });

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 0, 20, 12));
  api = fakeApi();
  api.categories = [category(), leisure];
  api.transactions = [transaction()];
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
});

const main = () => within(screen.getByRole("main"));
const saves = () => api.requests.filter(({ method }) => method === "PUT");
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
const rowText = (description: string) =>
  main().getByText(description).closest("tr, li")?.textContent;

async function open(stored?: Partial<Transaction>) {
  if (stored) {
    api.transactions = [transaction(stored)];
  }
  const user = renderApp("/transactions");
  await screen.findByText("Mercado Exemplo");
  return user;
}

async function openPanel(stored?: Partial<Transaction>) {
  const user = await open(stored);
  await user.click(main().getByRole("button", { name: "Mercado Exemplo" }));
  const panel = within(await screen.findByRole("dialog", { name: "Mercado Exemplo" }));
  return { user, panel };
}

async function choose(user: UserEvent, field: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
}

const counts = () => screen.getByRole("switch", { name: "Contar nos totais" });
const save = () => screen.getByRole("button", { name: "Salvar" });

describe("what the list shows of each transaction", () => {
  const stored: [string, Partial<Transaction>, string, string][] = [
    ["a category", { categoryId: "category-1" }, "Mercado", "Mercado, Cartão 0000"],
    ["no category", {}, "Sem categoria", "Sem categoria"],
    [
      "a reason",
      { ignoredReason: "own_transfer" },
      "Entre minhas contas",
      "Entre minhas contas, Cartão 0000",
    ],
    [
      "a refund with a category",
      { categoryId: "category-1", amountCents: 100 },
      "Mercado",
      "Mercado, estorno",
    ],
    ["a refund without one", { amountCents: 100 }, "Sem categoria", "Sem categoria, estorno"],
  ];

  it.each(stored)("shows %s in its column", async (_, changes, column) => {
    await open(changes);

    const row = main().getByText("Mercado Exemplo").closest("tr") as HTMLElement;
    expect(within(row).getAllByRole("cell")[1]).toHaveTextContent(column);
  });

  it.each(stored)("shows %s under the description on mobile", async (_, changes, __, detail) => {
    stubMobileViewport();
    await open(changes);

    expect(rowText("Mercado Exemplo")).toContain(`Mercado Exemplo${detail}`);
  });
});

describe("correcting a transaction", () => {
  it.each([
    ["the account", {}, "−R$ 341,17 em 15 de janeiro, Cartão 0000"],
    [
      "the installment",
      { installment: { number: 3, total: 10 } },
      "−R$ 341,17 em 15 de janeiro, parcela 3 de 10",
    ],
  ])("opens with what it is, with %s", async (_, changes, summary) => {
    const { panel } = await openPanel(changes);

    expect(panel.getByText((text) => text.replace(/\s/g, " ") === summary)).toBeInTheDocument();
    expect(counts()).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Categoria" })).toHaveTextContent("Sem categoria");
  });

  it("gives a category, which the list then shows", async () => {
    const { user } = await openPanel();

    await choose(user, "Categoria", "Lazer");
    await user.click(save());

    await closed();
    expect(saves()).toEqual([
      {
        method: "PUT",
        path: "/api/transactions/transaction-1/correction",
        body: { categoryId: "category-2" },
      },
    ]);
    expect(rowText("Mercado Exemplo")).toContain("Lazer");
  });

  it("takes the category back", async () => {
    const { user } = await openPanel({ categoryId: "category-2" });
    expect(screen.getByRole("combobox", { name: "Categoria" })).toHaveTextContent("Lazer");

    await choose(user, "Categoria", "Sem categoria");
    await user.click(save());

    await closed();
    expect(saves()[0]?.body).toEqual({ categoryId: null });
    expect(rowText("Mercado Exemplo")).toContain("Sem categoria");
  });

  it.each([
    ["Entre minhas contas", "own_transfer"],
    ["Repasse", "passed_on"],
    ["Pagamento de fatura", "card_bill"],
    ["Devolvido", "returned"],
    ["Outro", "other"],
  ])("leaves it out of the totals as %s", async (label, ignoredReason) => {
    const { user } = await openPanel({ categoryId: "category-2" });

    await user.click(counts());
    expect(screen.queryByRole("combobox", { name: "Categoria" })).not.toBeInTheDocument();
    expect(screen.getByText("Continua na lista, mas fora dos totais.")).toBeInTheDocument();
    expect(save()).toBeDisabled();
    await choose(user, "Motivo", label);
    await user.click(save());

    await closed();
    expect(saves()[0]?.body).toEqual({ ignoredReason });
    expect(rowText("Mercado Exemplo")).toContain(label);
  });

  it("counts it again", async () => {
    const { user } = await openPanel({ ignoredReason: "returned" });
    expect(counts()).not.toBeChecked();
    expect(screen.getByRole("combobox", { name: "Motivo" })).toHaveTextContent("Devolvido");

    await user.click(counts());
    await user.click(save());

    await closed();
    expect(saves()[0]?.body).toEqual({ categoryId: null });
    expect(rowText("Mercado Exemplo")).toContain("Sem categoria");
  });

  it("says what a category does with a refund", async () => {
    await openPanel({ amountCents: 4117 });

    expect(screen.getByRole("combobox", { name: "Categoria" })).toHaveAccessibleDescription(
      "Diminui o gasto desta categoria em janeiro.",
    );
  });

  it("starts again from what is saved after being cancelled", async () => {
    const { user } = await openPanel();
    await choose(user, "Categoria", "Lazer");
    await user.click(counts());

    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await closed();
    await user.click(main().getByRole("button", { name: "Mercado Exemplo" }));

    expect(await screen.findByRole("combobox", { name: "Categoria" })).toHaveTextContent(
      "Sem categoria",
    );
    expect(counts()).toBeChecked();
    expect(saves()).toEqual([]);
  });

  it.each(waysToDismiss)("closes with %s and changes nothing", async (_, dismiss) => {
    const { user } = await openPanel();

    await dismiss(user);

    await closed();
    expect(saves()).toEqual([]);
  });

  it.each(waysToDismiss)("does not close with %s while it saves", async (_, dismiss) => {
    api.respond(
      "PUT /api/transactions/transaction-1/correction",
      () => new Promise<Response>(() => {}),
    );
    const { user } = await openPanel();
    await user.click(save());

    await dismiss(user);

    expect(screen.getByRole("dialog", { name: "Mercado Exemplo" })).toBeInTheDocument();
    expect(saves()).toHaveLength(1);
  });

  it.each([
    [404, "NOT_FOUND", "Este lançamento ou a categoria não existe mais. Feche e confira a lista."],
    [500, "INTERNAL_ERROR", "O que você digitou continua aqui. Tente de novo."],
  ])("says why it could not save: %i", async (status, code, text) => {
    api.fail("PUT /api/transactions/transaction-1/correction", status, code);
    const { user } = await openPanel();
    await choose(user, "Categoria", "Lazer");

    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByRole("combobox", { name: "Categoria" })).toHaveTextContent("Lazer");
  });

  it("loads the categories again, for their counts", async () => {
    const { user } = await openPanel();
    const loads = () => api.requests.filter(({ path }) => path === "/api/categories").length;
    const before = loads();

    await user.click(save());

    await closed();
    expect(loads()).toBe(before + 1);
  });
});

describe("creating a category from the field", () => {
  async function openNew() {
    const { user } = await openPanel();
    await choose(user, "Categoria", "Criar categoria");
    const category = within(await screen.findByRole("dialog", { name: "Nova categoria" }));
    return { user, category };
  }

  const nameField = () => screen.getByRole("textbox", { name: "Nome" });
  const panelClosed = () =>
    waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Nova categoria" })).not.toBeInTheDocument(),
    );
  const created = () =>
    api.requests.filter(({ method, path }) => method === "POST" && path === "/api/categories");

  it.each([
    [
      "the button",
      (user: UserEvent) => user.click(screen.getByRole("button", { name: "Criar categoria" })),
    ],
    ["Enter", (user: UserEvent) => user.type(nameField(), "{Enter}")],
  ])("selects the new one with %s, without saving the transaction", async (_, submit) => {
    const { user } = await openNew();
    await user.type(nameField(), "Casa");

    await submit(user);

    await panelClosed();
    expect(created()).toEqual([
      { method: "POST", path: "/api/categories", body: { name: "Casa", color: "blue" } },
    ]);
    expect(saves()).toEqual([]);
    expect(screen.getByRole("combobox", { name: "Categoria" })).toHaveTextContent("Casa");

    await user.click(save());

    await closed();
    expect(saves()[0]?.body).toEqual({ categoryId: api.categories.at(-1)?.id });
    expect(rowText("Mercado Exemplo")).toContain("Casa");
  });

  it("keeps what was chosen before when cancelled", async () => {
    const { user } = await openPanel({ categoryId: "category-2" });
    await choose(user, "Categoria", "Criar categoria");
    const category = within(await screen.findByRole("dialog", { name: "Nova categoria" }));

    await user.click(category.getByRole("button", { name: "Cancelar" }));

    await panelClosed();
    expect(screen.getByRole("combobox", { name: "Categoria" })).toHaveTextContent("Lazer");
    expect(created()).toEqual([]);
  });

  it("closes only the category with Escape", async () => {
    const { user } = await openNew();

    await user.keyboard("{Escape}");

    await panelClosed();
    expect(screen.getByRole("dialog", { name: "Mercado Exemplo" })).toBeInTheDocument();
  });

  it("says why the category was not created, and creates nothing on the transaction", async () => {
    api.fail("POST /api/categories", 409, "CATEGORY_NAME_TAKEN");
    const { user, category } = await openNew();
    await user.type(nameField(), "Lazer");

    await user.click(category.getByRole("button", { name: "Criar categoria" }));

    expect(await category.findByRole("alert")).toHaveTextContent(
      "Já existe uma categoria com esse nome. Use outro.",
    );
    expect(saves()).toEqual([]);
  });
});

it("offers to try again when the categories do not load", async () => {
  api.fail("GET /api/categories", 400);
  const user = renderApp("/transactions");

  expect(await screen.findByText("Não foi possível carregar")).toBeInTheDocument();
  api.responses.clear();
  await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

  expect(await screen.findByText("Mercado Exemplo")).toBeInTheDocument();
});
