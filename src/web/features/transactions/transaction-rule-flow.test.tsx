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

const leisure = category({ id: "category-2", name: "Lazer", color: "purple" });
const store = "Loja Exemplo PARC 03/10";

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 0, 20, 12));
  api = fakeApi();
  api.categories = [category(), leisure];
  api.transactions = [transaction({ description: store })];
  api.preview = preview({ matches: true, found: 3, changes: 2 });
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
});

const main = () => within(screen.getByRole("main"));
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
const writes = () =>
  api.requests.filter(
    ({ method, path }) =>
      method !== "GET" && !["/api/rules/preview", "/api/transactions/search"].includes(path),
  );
const previews = () =>
  api.requests.filter(({ path }) => path === "/api/rules/preview").map(({ body }) => body);
const ruleBox = () => screen.getByRole("checkbox", { name: "Criar uma regra para os próximos" });
const queryRuleBox = () => screen.queryByRole("checkbox", { name: /^Criar uma regra/ });
const applyBox = () => screen.getByRole("checkbox", { name: /^Aplicar/ });
const queryApplyBox = () => screen.queryByRole("checkbox", { name: /^Aplicar/ });
const textField = () => screen.getByRole("textbox", { name: "Quando a descrição contém" });
const save = () => screen.getByRole("button", { name: "Salvar" });
const found = () => screen.findByText("Encontra este lançamento e mais 2.");

async function choose(user: UserEvent, field: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
}

async function openPanel(stored: Partial<Transaction> = {}) {
  api.transactions = [transaction({ description: store, ...stored })];
  const user = renderApp("/transactions");
  const description = stored.description ?? store;
  await user.click(await screen.findByRole("button", { name: description }));
  await screen.findByRole("dialog", { name: description });
  return user;
}

async function openRule(stored: Partial<Transaction> = { categoryId: "category-1" }) {
  const user = await openPanel(stored);
  await user.click(ruleBox());
  await found();
  return user;
}

describe("the choice of creating a rule", () => {
  it("is offered once there is a category, unchecked", async () => {
    const user = await openPanel();
    expect(queryRuleBox()).not.toBeInTheDocument();

    await choose(user, "Categoria", "Lazer");

    expect(ruleBox()).not.toBeChecked();
    expect(
      screen.queryByRole("textbox", { name: "Quando a descrição contém" }),
    ).not.toBeInTheDocument();
    expect(previews()).toEqual([]);
  });

  it("is offered once there is a reason not to count", async () => {
    const user = await openPanel({ categoryId: "category-1" });

    await user.click(screen.getByRole("switch", { name: "Contar nos totais" }));
    expect(queryRuleBox()).not.toBeInTheDocument();
    await choose(user, "Motivo", "Repasse");

    expect(ruleBox()).not.toBeChecked();
  });

  it("shows the suggested text, what it finds and the others it can change", async () => {
    await openRule();

    expect(textField()).toHaveValue("Loja Exemplo");
    expect(textField()).toHaveAccessibleDescription("Encontra este lançamento e mais 2.");
    expect(applyBox()).toBeChecked();
    expect(applyBox()).toHaveAccessibleName("Aplicar também aos outros 2");
    expect(applyBox()).toHaveAccessibleDescription("O que você corrigiu à mão não muda.");
    expect(previews()).toEqual([{ text: "Loja Exemplo", transactionId: "transaction-1" }]);
  });

  it("names the only other one in the singular", async () => {
    api.preview = preview({ matches: true, found: 2, changes: 1 });
    const user = await openPanel({ categoryId: "category-1" });

    await user.click(ruleBox());

    expect(await screen.findByText("Encontra este lançamento e mais 1.")).toBeInTheDocument();
    expect(applyBox()).toHaveAccessibleName("Aplicar também ao outro");
  });

  it("is unchecked again after the panel is closed", async () => {
    const user = await openRule();

    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await closed();
    await user.click(main().getByRole("button", { name: store }));
    await screen.findByRole("dialog");

    expect(ruleBox()).not.toBeChecked();
    expect(writes()).toEqual([]);
  });

  it("does not show what the transaction opened before had", async () => {
    api.transactions = [transaction({ description: store, categoryId: "category-1" })];
    api.transactions.push(
      transaction({ id: "transaction-2", description: "Padaria", categoryId: "category-1" }),
    );
    const user = renderApp("/transactions");
    await user.click(await screen.findByRole("button", { name: store }));
    await user.click(ruleBox());
    await found();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await closed();
    api.respond("POST /api/rules/preview", () => new Promise<Response>(() => {}));

    await user.click(main().getByRole("button", { name: "Padaria" }));
    await screen.findByRole("dialog", { name: "Padaria" });
    await user.click(ruleBox());

    expect(textField()).toHaveAccessibleDescription("Procurando lançamentos…");
    expect(queryApplyBox()).not.toBeInTheDocument();
    expect(save()).toBeDisabled();
  });
});

describe("saving with a rule", () => {
  it("sends only the rule, even with nothing else changed", async () => {
    const user = await openRule();

    await user.click(save());

    await closed();
    expect(writes()).toEqual([
      {
        method: "POST",
        path: "/api/rules",
        body: {
          text: "Loja Exemplo",
          apply: true,
          transactionId: "transaction-1",
          categoryId: "category-1",
        },
      },
    ]);
  });

  it("gives the reason and the text as changed, without applying to the others", async () => {
    const user = await openPanel();
    await user.click(screen.getByRole("switch", { name: "Contar nos totais" }));
    await choose(user, "Motivo", "Pagamento de fatura");
    await user.click(ruleBox());
    await user.clear(textField());
    await user.type(textField(), " loja ");
    await waitFor(() => expect(save()).toBeEnabled());
    await user.click(applyBox());

    await user.click(save());

    await closed();
    expect(writes().map(({ body }) => body)).toEqual([
      {
        text: "loja",
        apply: false,
        transactionId: "transaction-1",
        ignoredReason: "card_bill",
      },
    ]);
    await user.click(await main().findByRole("tab", { name: "Ignorados 1" }));
    expect((await main().findByText(store)).closest("tr")).toHaveTextContent("Pagamento de fatura");
  });

  it("does not offer nor ask to apply when there are no others", async () => {
    api.preview = preview({ matches: true, found: 1, changes: 0 });
    const user = await openPanel({ categoryId: "category-1" });

    await user.click(ruleBox());
    await screen.findByText("Encontra só este lançamento.");
    expect(queryApplyBox()).not.toBeInTheDocument();
    await user.click(save());

    await closed();
    expect(writes()[0]?.body).toMatchObject({ apply: false });
  });

  it("corrects as usual when the choice is unchecked again", async () => {
    const user = await openRule();
    await choose(user, "Categoria", "Lazer");
    await user.click(ruleBox());

    await user.click(save());

    await closed();
    expect(writes()).toEqual([
      {
        method: "PUT",
        path: "/api/transactions/transaction-1/correction",
        body: { categoryId: "category-2" },
      },
    ]);
  });

  it("corrects as usual when the category is taken back", async () => {
    const user = await openRule();

    await choose(user, "Categoria", "Sem categoria");
    expect(queryRuleBox()).not.toBeInTheDocument();
    await user.click(save());

    await closed();
    expect(writes().map(({ method }) => method)).toEqual(["PUT"]);
  });

  it.each([
    ["one letter", "a", "Pelo menos 2 letras ou números."],
    [
      "words that it does not have",
      "mercado",
      "Este lançamento não tem essas palavras. Use parte da descrição do banco.",
    ],
  ])("cannot with %s, and says why", async (_, text, explanation) => {
    const user = await openRule();
    api.preview = preview({ matches: false, found: 0, changes: 0 });

    await user.clear(textField());
    await user.type(textField(), `${text}{Enter}`);

    await waitFor(() => expect(textField()).toHaveAccessibleDescription(explanation));
    expect(textField()).toBeInvalid();
    expect(save()).toBeDisabled();
    await user.type(textField(), "{Enter}");
    expect(writes()).toEqual([]);
  });

  it("can when the preview fails, as the API checks the words", async () => {
    api.fail("POST /api/rules/preview", 400);
    const user = await openPanel({ categoryId: "category-1" });

    await user.click(ruleBox());

    expect(
      await screen.findByText("Não foi possível ver o que a regra encontra."),
    ).toBeInTheDocument();
    expect(applyBox()).toHaveAccessibleName("Aplicar também aos outros");
    await user.click(save());
    await closed();
    expect(writes()[0]?.body).toMatchObject({ apply: true });
  });

  it.each([
    [409, "RULE_TEXT_TAKEN", "Já existe uma regra com esse texto. Use outro."],
    [
      400,
      "RULE_TEXT_MISMATCH",
      "Este lançamento não tem essas palavras. Use parte da descrição do banco.",
    ],
    [404, "NOT_FOUND", "Este lançamento ou a categoria não existe mais. Feche e confira a lista."],
    [500, "INTERNAL_ERROR", "O que você digitou continua aqui. Tente de novo."],
  ])("stays open with what was typed after %i %s", async (status, code, message) => {
    api.fail("POST /api/rules", status, code);
    const user = await openRule();
    await user.type(textField(), " parc");
    await waitFor(() => expect(save()).toBeEnabled());

    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(textField()).toHaveValue("Loja Exemplo parc");
    expect(ruleBox()).toBeChecked();
  });

  it("does not close while it saves", async () => {
    api.respond("POST /api/rules", () => new Promise<Response>(() => {}));
    const user = await openRule();
    await user.click(save());

    await user.keyboard("{Escape}");

    expect(screen.getByRole("dialog", { name: store })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(save()).toBeDisabled();
  });

  it("works in the drawer on mobile", async () => {
    stubMobileViewport();
    const user = await openRule();

    await user.click(save());

    await closed();
    expect(writes().map(({ path }) => path)).toEqual(["/api/rules"]);
  });

  it("creates a category inside the panel without saving the transaction", async () => {
    const user = await openRule();

    await choose(user, "Categoria", "Criar categoria");
    await user.type(await screen.findByRole("textbox", { name: "Nome" }), "Casa{Enter}");

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Nova categoria" })).not.toBeInTheDocument(),
    );
    expect(writes().map(({ path }) => path)).toEqual(["/api/categories"]);
    expect(ruleBox()).toBeChecked();

    await user.click(save());

    await closed();
    expect(writes().at(-1)).toMatchObject({
      path: "/api/rules",
      body: { categoryId: api.categories.at(-1)?.id },
    });
  });
});
