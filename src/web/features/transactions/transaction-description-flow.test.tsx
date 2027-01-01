import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { category } from "../../../../test/web/categories-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderApp } from "../../../../test/web/render-app";
import { preview } from "../../../../test/web/rules-fixtures";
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

const bank = "PAG Loja Exemplo 03/10";
const rename = "PUT /api/transactions/transaction-1/description";
const correct = "PUT /api/transactions/transaction-1/correction";

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 0, 20, 12));
  api = fakeApi();
  api.categories = [category(), category({ id: "category-2", name: "Lazer", color: "purple" })];
  api.preview = preview({ matches: true, found: 1, changes: 0 });
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
});

const main = () => within(screen.getByRole("main"));
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
const writes = () =>
  api.requests
    .filter(
      ({ method, path }) =>
        method !== "GET" && !["/api/rules/preview", "/api/transactions/search"].includes(path),
    )
    .map(({ method, path, body }) => [`${method} ${path}`, body]);
const nameField = () => screen.getByRole("textbox", { name: "Descrição" });
const save = () => screen.getByRole("button", { name: "Salvar" });
const rowOf = (description: string) =>
  main().getByRole("button", { name: description }).closest("tr, li");

async function open(stored: Partial<Transaction> = {}) {
  api.transactions = [transaction({ description: bank, ...stored })];
  const user = renderApp("/transactions");
  await screen.findByRole("button", { name: stored.ownDescription ?? bank });
  return user;
}

async function openPanel(stored: Partial<Transaction> = {}) {
  const user = await open(stored);
  const title = stored.ownDescription ?? bank;
  await user.click(main().getByRole("button", { name: title }));
  await screen.findByRole("dialog", { name: title });
  return user;
}

async function choose(user: UserEvent, field: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
}

async function retype(user: UserEvent, value: string) {
  await user.clear(nameField());
  if (value) {
    await user.type(nameField(), value);
  }
}

const purchase = "GET /api/transactions/transaction-1/purchase";

describe("the name of an installment", () => {
  const installment = { installment: { number: 3, total: 10 } };

  it.each([
    [
      "goes to every installment",
      true,
      "O nome vale para todas as parcelas desta compra, também as que ainda vão chegar. Apagá-lo volta ao do banco em todas.",
    ],
    [
      "stays in this one, with an equal purchase",
      false,
      "Há outra compra igual a esta nesta conta, então o nome vale só para esta parcela.",
    ],
  ])("says before saving that it %s", async (_, namesAll, text) => {
    api.respond(purchase, () => Response.json({ namesAll }));
    await openPanel(installment);

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(nameField()).toHaveAccessibleDescription(`No banco: ${bank} ${text}`);
  });

  it("does not promise it when it could not be told", async () => {
    api.fail(purchase, 400);
    await openPanel(installment);

    expect(
      await screen.findByText("O nome pode valer para todas as parcelas desta compra."),
    ).toBeInTheDocument();
  });

  it("says nothing of the sort about what is not one", async () => {
    await openPanel();

    expect(screen.queryByText(/todas as parcelas/)).not.toBeInTheDocument();
    expect(api.requests.map(({ path }) => path)).not.toContain(
      "/api/transactions/transaction-1/purchase",
    );
  });
});

describe.each([
  ["desktop", () => {}],
  ["mobile", stubMobileViewport],
])("the name of a transaction on %s", (_, resize) => {
  beforeEach(() => {
    resize();
  });

  it("is shown in place of the bank description, in the list and in the panel", async () => {
    await openPanel({ ownDescription: "Padaria" });

    expect(screen.queryByText(bank)).not.toBeInTheDocument();
    expect(nameField()).toHaveValue("Padaria");
    expect(nameField()).toHaveAccessibleDescription(`No banco: ${bank}`);
  });

  it("is saved alone, without a correction", async () => {
    const user = await openPanel({ categoryId: "category-1" });
    expect(nameField()).toHaveValue("");
    expect(nameField()).toHaveAccessibleDescription(`No banco: ${bank}`);

    await retype(user, "  Padaria ");
    await user.click(save());

    await closed();
    expect(writes()).toEqual([[rename, { description: "Padaria" }]]);
    expect(rowOf("Padaria")).toHaveTextContent("Mercado");
  });

  it.each([
    ["cleared", ""],
    ["typed as the bank description", bank],
  ])("goes back to the bank one when it is %s", async (__, value) => {
    const user = await openPanel({ ownDescription: "Padaria" });

    await retype(user, value);
    await user.click(save());

    await closed();
    expect(writes()).toEqual([[rename, { description: null }]]);
    expect(main().getByRole("button", { name: bank })).toBeInTheDocument();
  });
});

describe("what saving sends", () => {
  it.each([
    ["nothing was changed", { ownDescription: "Padaria" }, "Padaria"],
    ["the bank description is typed on one without a name", {}, bank],
  ])("is nothing when %s", async (_, stored, value) => {
    const user = await openPanel(stored);

    await retype(user, value);
    await user.click(save());

    await closed();
    expect(writes()).toEqual([]);
  });

  it("is only the correction when the name was left as it was", async () => {
    const user = await openPanel({ ownDescription: "Padaria" });

    await choose(user, "Categoria", "Lazer");
    await user.click(save());

    await closed();
    expect(writes()).toEqual([[correct, { categoryId: "category-2" }]]);
  });

  it("is the name and then the correction when both changed", async () => {
    const user = await openPanel();

    await retype(user, "Padaria");
    await choose(user, "Categoria", "Lazer");
    await user.click(save());

    await closed();
    expect(writes()).toEqual([
      [rename, { description: "Padaria" }],
      [correct, { categoryId: "category-2" }],
    ]);
    expect(rowOf("Padaria")).toHaveTextContent("Lazer");
  });

  it("is a rule with the words of the bank description, for one with a name", async () => {
    const user = await openPanel({ categoryId: "category-1" });

    await retype(user, "Padaria");
    await user.click(screen.getByRole("checkbox", { name: "Criar uma regra para os próximos" }));
    expect(screen.getByRole("textbox", { name: "Quando a descrição contém" })).toHaveValue(
      "PAG Loja Exemplo",
    );
    await screen.findByText("Encontra só este lançamento.");
    await user.click(save());

    await closed();
    expect(writes()).toEqual([
      [rename, { description: "Padaria" }],
      [
        "POST /api/rules",
        {
          text: "PAG Loja Exemplo",
          apply: false,
          categoryId: "category-1",
          transactionId: "transaction-1",
        },
      ],
    ]);
  });

  it("suggests the words of the bank description for one that already has a name", async () => {
    const user = await openPanel({ ownDescription: "Padaria", categoryId: "category-1" });

    await user.click(screen.getByRole("checkbox", { name: "Criar uma regra para os próximos" }));

    expect(screen.getByRole("textbox", { name: "Quando a descrição contém" })).toHaveValue(
      "PAG Loja Exemplo",
    );
  });
});

describe("when saving fails", () => {
  it("sends nothing after the name, and keeps the panel open", async () => {
    const user = await openPanel();
    api.fail(rename, 500);

    await retype(user, "Padaria");
    await choose(user, "Categoria", "Lazer");
    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível salvar");
    expect(writes()).toEqual([[rename, { description: "Padaria" }]]);
    expect(nameField()).toHaveValue("Padaria");
  });

  it("keeps the saved name when the correction fails, and saving again finishes", async () => {
    const user = await openPanel();
    api.fail(correct, 500);

    await retype(user, "Padaria");
    await choose(user, "Categoria", "Lazer");
    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível salvar");
    expect(screen.getByRole("dialog", { name: "Padaria" })).toBeInTheDocument();
    api.responses.delete(correct);
    await user.click(save());

    await closed();
    expect(writes()).toEqual([
      [rename, { description: "Padaria" }],
      [correct, { categoryId: "category-2" }],
      [correct, { categoryId: "category-2" }],
    ]);
    expect(rowOf("Padaria")).toHaveTextContent("Lazer");
  });

  it("takes back a saved name that is undone before saving again", async () => {
    const user = await openPanel();
    api.fail(correct, 500);
    await retype(user, "Padaria");
    await choose(user, "Categoria", "Lazer");
    await user.click(save());
    await screen.findByRole("alert");

    api.responses.delete(correct);
    await retype(user, "");
    await user.click(save());

    await closed();
    expect(writes().slice(2)).toEqual([
      [rename, { description: null }],
      [correct, { categoryId: "category-2" }],
    ]);
    expect(main().getByRole("button", { name: bank })).toBeInTheDocument();
  });

  it("says that a transaction which can no longer be renamed may have left the bank", async () => {
    const user = await openPanel();
    api.fail(rename, 404, "NOT_FOUND");

    await retype(user, "Padaria");
    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Este lançamento não existe mais, ou o banco deixou de mostrá-lo.",
    );
  });

  it("does not show the failure of the name once it is left as it was", async () => {
    const user = await openPanel();
    api.fail(rename, 500);
    api.fail(correct, 404, "NOT_FOUND");
    await retype(user, "Padaria");
    await choose(user, "Categoria", "Lazer");
    await user.click(save());
    await screen.findByRole("alert");

    await retype(user, "");
    await user.click(save());

    expect(await screen.findByText(/não existe mais/)).toBeInTheDocument();
  });
});

it("shows the name of what is in review, with the bank description", async () => {
  const user = await open({ ownDescription: "Padaria", needsReview: true });

  await user.click(main().getByRole("button", { name: "Padaria" }));

  const panel = within(await screen.findByRole("dialog", { name: "Padaria" }));
  expect(panel.getByText(`No banco: ${bank}`)).toBeInTheDocument();
});
