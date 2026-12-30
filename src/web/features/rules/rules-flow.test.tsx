import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { category } from "../../../../test/web/categories-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderApp } from "../../../../test/web/render-app";
import { preview, rule } from "../../../../test/web/rules-fixtures";
import { stubMobileViewport } from "../../../../test/web/viewport";

let api: ReturnType<typeof fakeApi>;

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

const leisure = category({ id: "category-2", name: "Lazer", color: "purple" });

beforeEach(() => {
  // Dates of the current year are shown without it.
  vi.setSystemTime(new Date(2026, 0, 20, 12));
  api = fakeApi();
  api.categories = [category(), leisure];
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
});

const sent = (method: string, path: string) =>
  api.requests.filter((request) => request.method === method && request.path === path);
const writes = () =>
  api.requests.filter(({ method, path }) => method !== "GET" && path !== "/api/rules/preview");
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
const textField = () => screen.getByRole("textbox", { name: "Quando a descrição contém" });
const applyBox = () => screen.getByRole("checkbox", { name: /^Aplicar/ });
const button = (name: string) => screen.getByRole("button", { name });

async function choose(user: UserEvent, field: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
}

async function open(path = "/categories?tab=rules") {
  const user = renderApp(path);
  await screen.findByRole("heading", { level: 1 });
  await waitFor(() =>
    expect(screen.queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument(),
  );
  return user;
}

async function openNew() {
  const user = await open();
  await user.click(button("Nova regra"));
  await screen.findByRole("dialog", { name: "Nova regra" });
  return user;
}

async function openEdit(changes: Parameters<typeof rule>[0] = {}) {
  api.rules = [rule({ transactionCount: 31, ...changes })];
  const user = await open();
  await user.click(button("MERCADO EXEMPLO"));
  await screen.findByRole("dialog", { name: "MERCADO EXEMPLO" });
  return user;
}

describe("the tabs of the page", () => {
  it("switch between categories and rules, and are kept in the address", async () => {
    api.rules = [rule()];
    const user = await open("/categories");

    expect(screen.getByRole("tab", { name: "Categorias 2" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await user.click(screen.getByRole("tab", { name: "Regras 1" }));

    expect(await screen.findByRole("button", { name: "MERCADO EXEMPLO" })).toBeInTheDocument();
    expect(button("Nova regra")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nova categoria" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Categorias 2" }));

    expect(button("Nova categoria")).toBeInTheDocument();
  });

  it("opens the rules from the address", async () => {
    await open();

    expect(screen.getByRole("tab", { name: "Regras 0" })).toHaveAttribute("aria-selected", "true");
  });
});

describe("rules list", () => {
  it("says that a rule can also be made from a transaction, while there is none", async () => {
    await open();

    expect(
      screen.getByText(
        "Uma regra categoriza sozinha o que se repete. Você também pode criar uma ao corrigir um lançamento.",
      ),
    ).toBeInTheDocument();
  });

  const rules = [
    rule({ transactionCount: 48 }),
    rule({
      id: "rule-2",
      text: "PAGAMENTO FATURA",
      categoryId: null,
      ignoredReason: "card_bill",
      transactionCount: 12,
    }),
  ];

  it("shows what each rule looks for, does and categorized", async () => {
    api.rules = rules;
    await open();

    const cells = (text: string) =>
      within(screen.getByRole("button", { name: text }).closest("tr") as HTMLElement)
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(cells("MERCADO EXEMPLO")).toEqual(["MERCADO EXEMPLO", "", "Mercado", "", "48", ""]);
    expect(cells("PAGAMENTO FATURA")).toEqual([
      "PAGAMENTO FATURA",
      "",
      "Não contarPagamento de fatura",
      "Pagamento de fatura",
      "12",
      "",
    ]);
    expect(screen.getByText("1 a 2 de 2 regras")).toBeInTheDocument();
    expect(screen.getByText("Se duas regras servirem, vale a de texto mais longo.")).toBeVisible();
  });

  it("shows items on mobile, with the result under the text", async () => {
    stubMobileViewport();
    api.rules = rules;
    await open();

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(/Se duas regras servirem/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "MERCADO EXEMPLOMercado48",
      "PAGAMENTO FATURANão contar, pagamento de fatura12",
    ]);
    expect(button("Nova regra")).toHaveTextContent("");
  });

  it("says that there is none yet", async () => {
    await open();

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Nenhuma regra ainda");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("offers to try again when the list does not load", async () => {
    api.rules = rules;
    api.fail("GET /api/rules", 400);
    const user = await open();
    api.responses.clear();

    await user.click(button("Tentar de novo"));

    expect(await screen.findByRole("button", { name: "MERCADO EXEMPLO" })).toBeInTheDocument();
  });
});

describe("new rule", () => {
  it("shows what it finds, and creates the rule applying it to what is imported", async () => {
    const user = await openNew();
    expect(button("Criar regra")).toBeDisabled();

    await user.type(textField(), "Farmacia Exemplo");
    await choose(user, "Categoria", "Lazer");

    expect(await screen.findByText("Encontra 3 lançamentos já importados")).toBeInTheDocument();
    expect(screen.getByText("9 de janeiro")).toBeInTheDocument();
    expect(screen.getByText("−R$ 129,90", { normalizer: (text) => text.replace(/\s/g, " ") }));
    expect(screen.getByRole("checkbox", { name: "Aplicar aos 3 lançamentos" })).toBeChecked();
    // Asked after the typing stops, and not for each letter.
    await waitFor(() =>
      expect(sent("POST", "/api/rules/preview").at(-1)?.body).toEqual({ text: "Farmacia Exemplo" }),
    );
    expect(sent("POST", "/api/rules/preview").length).toBeLessThan(5);

    await user.click(button("Criar regra"));

    await closed();
    expect(writes().map(({ method, path, body }) => [method, path, body])).toEqual([
      ["POST", "/api/rules", { text: "Farmacia Exemplo", apply: true, categoryId: leisure.id }],
    ]);
    expect(await screen.findByRole("button", { name: "Farmacia Exemplo" })).toBeInTheDocument();
  });

  it("can leave out what is imported, and give a reason not to count", async () => {
    const user = await openNew();

    await user.type(textField(), "Pagamento fatura");
    await user.click(screen.getByRole("button", { name: "Não contar", pressed: false }));
    await choose(user, "Motivo", "Pagamento de fatura");
    await user.click(await screen.findByRole("checkbox", { name: "Aplicar aos 3 lançamentos" }));
    await user.click(button("Criar regra"));

    await closed();
    expect(writes().map(({ body }) => body)).toEqual([
      { text: "Pagamento fatura", apply: false, ignoredReason: "card_bill" },
    ]);
  });

  it("needs two letters or digits, and asks for nothing before that", async () => {
    const user = await openNew();
    await choose(user, "Categoria", "Lazer");

    await user.type(textField(), "a - *");

    expect(screen.getByText("Pelo menos 2 letras ou números.")).toBeInTheDocument();
    expect(button("Criar regra")).toBeDisabled();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await user.type(textField(), "b");
    expect(await screen.findByRole("checkbox")).toBeInTheDocument();
    expect(sent("POST", "/api/rules/preview")).toHaveLength(1);
  });

  it("has no category by default, and does not offer to leave it without one", async () => {
    const user = await openNew();
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));

    expect(await screen.findByRole("option", { name: "Criar categoria" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Sem categoria" })).not.toBeInTheDocument();
  });

  it("starts a category created from the list with the least used color", async () => {
    api.categories = [...api.categories, category({ id: "3", name: "Casa", color: "blue" })];
    const user = await openNew();

    await choose(user, "Categoria", "Criar categoria");

    expect(await screen.findByRole("radio", { name: "Amarelo" })).toBeChecked();
  });

  it("picks the category created from the list", async () => {
    const user = await openNew();
    await user.type(textField(), "Loja Exemplo");
    await choose(user, "Categoria", "Criar categoria");
    await user.type(await screen.findByRole("textbox", { name: "Nome" }), "Casa");
    await user.click(button("Criar categoria"));

    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Categoria" })).toHaveTextContent("Casa"),
    );
    await user.click(button("Criar regra"));

    await waitFor(() => expect(sent("POST", "/api/rules")).toHaveLength(1));
    expect(sent("POST", "/api/rules")[0]?.body).toMatchObject({
      categoryId: api.categories.at(-1)?.id,
    });
  });

  it("does not offer to apply what would change nothing", async () => {
    api.preview = preview({ found: 1, changes: 0, latest: [] });
    const user = await openNew();

    await user.type(textField(), "Loja Exemplo");

    expect(await screen.findByText("Encontra 1 lançamento já importado")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it.each([
    [{ found: 0, changes: 0 }, "Não encontra nenhum lançamento já importado"],
    [{ found: 1, changes: 1 }, "Encontra 1 lançamento já importado"],
  ])("tells %j", async (changes, summary) => {
    api.preview = preview({ ...changes, latest: [] });
    const user = await openNew();

    await user.type(textField(), "Loja Exemplo");

    expect(await screen.findByText(summary)).toBeInTheDocument();
  });

  it("can still be saved when the preview fails", async () => {
    api.fail("POST /api/rules/preview", 400);
    const user = await openNew();

    await user.type(textField(), "Loja Exemplo");
    await choose(user, "Categoria", "Lazer");

    expect(
      await screen.findByText("Não foi possível ver o que a regra encontra."),
    ).toBeInTheDocument();
    expect(applyBox()).toHaveAccessibleName("Aplicar aos lançamentos já importados");
    await user.click(button("Criar regra"));
    await closed();
  });

  it("keeps what was typed when the text is taken", async () => {
    api.fail("POST /api/rules", 409, "RULE_TEXT_TAKEN");
    const user = await openNew();
    await user.type(textField(), "Loja Exemplo");
    await choose(user, "Categoria", "Lazer");

    await user.click(button("Criar regra"));

    expect(
      await screen.findByText("Já existe uma regra com esse texto. Use outro."),
    ).toBeInTheDocument();
    expect(textField()).toHaveValue("Loja Exemplo");
  });

  it("starts empty again after being cancelled", async () => {
    const user = await openNew();
    await user.type(textField(), "Loja Exemplo");
    await user.click(button("Cancelar"));
    await closed();

    await user.click(button("Nova regra"));

    expect(await screen.findByRole("textbox", { name: "Quando a descrição contém" })).toHaveValue(
      "",
    );
    expect(writes()).toEqual([]);
  });
});

describe("edit a rule", () => {
  it("opens with what it has, and the box not checked", async () => {
    await openEdit();

    expect(screen.getByText("Categorizou 31 lançamentos")).toBeInTheDocument();
    expect(textField()).toHaveValue("MERCADO EXEMPLO");
    expect(screen.getByRole("button", { name: "Categorizar" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("combobox", { name: "Categoria" })).toHaveTextContent("Mercado");
    expect(
      await screen.findByRole("checkbox", { name: "Aplicar aos 3 lançamentos já importados" }),
    ).not.toBeChecked();
    expect(sent("POST", "/api/rules/preview")[0]?.body).toEqual({
      text: "MERCADO EXEMPLO",
      ruleId: "rule-1",
    });
  });

  it("opens a rule that leaves out of the totals with its reason", async () => {
    await openEdit({ categoryId: null, ignoredReason: "returned" });

    expect(screen.getByRole("button", { name: "Não contar" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("combobox", { name: "Motivo" })).toHaveTextContent("Devolvido");
  });

  it("saves without applying, unless asked", async () => {
    const user = await openEdit();

    await choose(user, "Categoria", "Lazer");
    await user.click(button("Salvar"));

    await closed();
    expect(writes().map(({ method, path, body }) => [method, path, body])).toEqual([
      [
        "PUT",
        "/api/rules/rule-1",
        { text: "MERCADO EXEMPLO", apply: false, categoryId: leisure.id },
      ],
    ]);
  });

  it("applies when the box is checked", async () => {
    const user = await openEdit();

    await user.click(await screen.findByRole("checkbox", { name: /^Aplicar/ }));
    await user.click(button("Salvar"));

    await closed();
    expect(writes()[0]?.body).toMatchObject({ apply: true });
  });

  it("says that it is gone when it was deleted meanwhile", async () => {
    api.fail("PUT /api/rules/rule-1", 404, "NOT_FOUND");
    const user = await openEdit();

    await user.click(button("Salvar"));

    expect(
      await screen.findByText("Essa regra ou categoria não existe mais. Feche e confira a lista."),
    ).toBeInTheDocument();
  });
});

describe("delete a rule", () => {
  async function ask(changes: Parameters<typeof rule>[0] = {}) {
    const user = await openEdit(changes);
    await user.click(button("Excluir"));
    await screen.findByRole("dialog", { name: "Excluir a regra MERCADO EXEMPLO?" });
    return user;
  }

  it("tells that what it categorized stays, and deletes it", async () => {
    const user = await ask();

    expect(
      screen.getByText(
        "Os 31 lançamentos que ela já categorizou não mudam. Os próximos ficam sem categoria, se nenhuma outra regra servir.",
      ),
    ).toBeInTheDocument();
    await user.click(button("Excluir regra"));

    await closed();
    expect(writes().map(({ method, path }) => [method, path])).toEqual([
      ["DELETE", "/api/rules/rule-1"],
    ]);
    expect(await screen.findByText("Nenhuma regra ainda")).toBeInTheDocument();
  });

  it.each([
    [1, "O lançamento que ela já categorizou não muda."],
    [0, "Ela ainda não categorizou nenhum lançamento."],
  ])("counts %s", async (transactionCount, message) => {
    await ask({ transactionCount });

    expect(
      screen.getByText(
        `${message} Os próximos ficam sem categoria, se nenhuma outra regra servir.`,
      ),
    ).toBeInTheDocument();
  });

  it.each([
    [31, "Aplicada a 31 lançamentos", "Os 31 lançamentos em que ela já foi aplicada não mudam."],
    [1, "Aplicada a 1 lançamento", "O lançamento em que ela já foi aplicada não muda."],
    [0, "Ainda não aplicada a lançamentos", "Ela ainda não foi aplicada a nenhum lançamento."],
  ])(
    "says that what an ignore rule leaves out counts again: %i",
    async (transactionCount, subtitle, message) => {
      await ask({ categoryId: null, ignoredReason: "card_bill", transactionCount });

      expect(screen.getByText(subtitle)).toBeInTheDocument();
      expect(
        screen.getByText(`${message} Os próximos voltam a contar, se nenhuma outra regra servir.`),
      ).toBeInTheDocument();
    },
  );

  it("asks in a drawer on mobile", async () => {
    stubMobileViewport();
    const user = await ask();

    await user.click(button("Cancelar"));

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Excluir a regra MERCADO EXEMPLO?" }),
      ).not.toBeInTheDocument(),
    );
    expect(writes()).toEqual([]);
  });

  it("tells why it could not delete", async () => {
    api.fail("DELETE /api/rules/rule-1", 404, "NOT_FOUND");
    const user = await ask();

    await user.click(button("Excluir regra"));

    expect(
      await screen.findByText("Essa regra ou categoria não existe mais. Feche e confira a lista."),
    ).toBeInTheDocument();
  });
});
