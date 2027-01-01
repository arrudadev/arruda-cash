import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

const name = "Conta de Luz Exemplo";
const rename = "PUT /api/transactions/transaction-1/description";
const move = "PUT /api/transactions/transaction-1/month";
const correct = "PUT /api/transactions/transaction-1/correction";

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 0, 20, 12));
  api = fakeApi();
  api.categories = [category(), category({ id: "category-2", name: "Lazer", color: "purple" })];
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
});

const main = () => within(screen.getByRole("main"));
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
const writes = () =>
  api.requests
    .filter(({ method, path }) => method !== "GET" && path !== "/api/transactions/search")
    .map(({ method, path, body }) => [`${method} ${path}`, body]);
const save = () => screen.getByRole("button", { name: "Salvar" });
const rowOf = (description: string) =>
  main().getByRole("button", { name: description }).closest("tr, li");
const monthButton = () => screen.getByRole("button", { name: /^Conta em: / });

async function open(stored: Partial<Transaction> = {}, address = "/transactions") {
  api.transactions = [transaction({ description: name, ...stored })];
  const user = renderApp(address);
  await screen.findByRole("button", { name });
  return user;
}

async function openPanel(stored: Partial<Transaction> = {}, address = "/transactions") {
  const user = await open(stored, address);
  await user.click(main().getByRole("button", { name }));
  await screen.findByRole("dialog", { name });
  return user;
}

async function chooseMonth(user: UserEvent, month: string) {
  await user.click(monthButton());
  await user.click(await screen.findByRole("button", { name: month }));
}

async function chooseCategory(user: UserEvent, option: string) {
  await user.click(screen.getByRole("combobox", { name: "Categoria" }));
  await user.click(await screen.findByRole("option", { name: option }));
}

describe.each([
  ["desktop", () => {}],
  ["mobile", stubMobileViewport],
])("the month of a transaction on %s", (_, resize) => {
  beforeEach(() => {
    resize();
  });

  it("is marked in the list when it is not the one of its date", async () => {
    await open({ date: "2025-12-29", ownMonth: "2026-01" });

    expect(rowOf(name)).toHaveTextContent("Conta em janeiro");
  });

  it("has no mark when it is the one of its date", async () => {
    await open();

    expect(main().queryByText(/^Conta em /)).not.toBeInTheDocument();
  });

  it("starts in the panel at the month of the payment", async () => {
    await openPanel();

    expect(monthButton()).toHaveAccessibleName("Conta em: janeiro de 2026");
  });

  it("is saved alone, and the transaction leaves the list of the other month", async () => {
    const user = await openPanel();

    await chooseMonth(user, "fevereiro de 2026");
    await user.click(save());

    await closed();
    expect(writes()).toEqual([[move, { month: "2026-02" }]]);
    expect(
      await screen.findByRole("heading", { name: "Nenhum lançamento em janeiro de 2026" }),
    ).toBeInTheDocument();
  });

  it("goes back to the one of the date when that one is chosen", async () => {
    const user = await openPanel({ date: "2025-12-29", ownMonth: "2026-01" });
    expect(monthButton()).toHaveAccessibleName("Conta em: janeiro de 2026");

    await user.click(monthButton());
    await user.click(await screen.findByRole("button", { name: "Ano anterior" }));
    await user.click(screen.getByRole("button", { name: "dezembro de 2025" }));
    await user.click(save());

    await closed();
    expect(writes()).toEqual([[move, { month: null }]]);
  });
});

describe("what saving sends", () => {
  it("is nothing when the month was left as it was", async () => {
    const user = await openPanel({ date: "2025-12-29", ownMonth: "2026-01" });

    await user.click(save());

    await closed();
    expect(writes()).toEqual([]);
  });

  it("is the name, the month and then the correction", async () => {
    const user = await openPanel();

    await user.type(screen.getByRole("textbox", { name: "Descrição" }), "Luz");
    await chooseMonth(user, "fevereiro de 2026");
    await chooseCategory(user, "Lazer");
    await user.click(save());

    await closed();
    expect(writes()).toEqual([
      [rename, { description: "Luz" }],
      [move, { month: "2026-02" }],
      [correct, { categoryId: "category-2" }],
    ]);
  });

  it("says in which month a refund lowers the category", async () => {
    const user = await openPanel({ amountCents: 4117 });

    await chooseMonth(user, "março de 2026");

    expect(screen.getByRole("dialog")).toHaveTextContent(
      "Diminui o gasto desta categoria em março.",
    );
  });
});

describe("when saving the month fails", () => {
  it("sends nothing after it, and keeps the panel open with what was chosen", async () => {
    const user = await openPanel();
    api.fail(move, 500);

    await chooseMonth(user, "fevereiro de 2026");
    await chooseCategory(user, "Lazer");
    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível salvar");
    expect(writes()).toEqual([[move, { month: "2026-02" }]]);
    expect(monthButton()).toHaveAccessibleName("Conta em: fevereiro de 2026");
  });

  it("does not repeat the name that was already saved", async () => {
    const user = await openPanel();
    api.fail(move, 500);
    await user.type(screen.getByRole("textbox", { name: "Descrição" }), "Luz");
    await chooseMonth(user, "fevereiro de 2026");
    await user.click(save());
    await screen.findByRole("alert");

    api.responses.delete(move);
    await user.click(save());

    await closed();
    expect(writes()).toEqual([
      [rename, { description: "Luz" }],
      [move, { month: "2026-02" }],
      [move, { month: "2026-02" }],
    ]);
  });

  it("says that a transaction which can no longer be moved may have left the bank", async () => {
    const user = await openPanel();
    api.fail(move, 404, "NOT_FOUND");

    await chooseMonth(user, "fevereiro de 2026");
    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Este lançamento não existe mais, ou o banco deixou de mostrá-lo.",
    );
  });
});

describe("when the correction fails after the month was saved", () => {
  async function failed() {
    const user = await openPanel();
    api.fail(correct, 500);
    await chooseMonth(user, "fevereiro de 2026");
    await chooseCategory(user, "Lazer");
    await user.click(save());
    await screen.findByRole("alert");
    api.responses.delete(correct);
    return user;
  }

  it("sends only the correction again", async () => {
    const user = await failed();

    await user.click(save());

    await closed();
    expect(writes()).toEqual([
      [move, { month: "2026-02" }],
      [correct, { categoryId: "category-2" }],
      [correct, { categoryId: "category-2" }],
    ]);
  });

  it("takes back a saved month that is undone before saving again", async () => {
    const user = await failed();

    await chooseMonth(user, "janeiro de 2026");
    await user.click(save());

    await closed();
    expect(writes().slice(2)).toEqual([
      [move, { month: null }],
      [correct, { categoryId: "category-2" }],
    ]);
  });
});

it("is not offered for what waits for review", async () => {
  const user = await open({ needsReview: true });

  await user.click(main().getByRole("button", { name }));
  await screen.findByRole("dialog", { name });

  expect(screen.queryByRole("button", { name: /^Conta em: / })).not.toBeInTheDocument();
});

it("is marked in the panel opened from the overview", async () => {
  api.transactions = [transaction({ description: name, date: "2025-12-29", ownMonth: "2026-01" })];
  const user = renderApp("/");
  await user.click(await screen.findByRole("button", { name: /^Sem categoria/ }));

  const panel = within(await screen.findByRole("dialog", { name: "Sem categoria" }));

  expect((await panel.findByRole("button", { name })).closest("li")).toHaveTextContent(
    "Conta em janeiro",
  );
});
