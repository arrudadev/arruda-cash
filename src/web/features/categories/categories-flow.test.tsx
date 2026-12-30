import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { waysToDismiss } from "../../../../test/web/accounts-screen";
import { category } from "../../../../test/web/categories-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderApp } from "../../../../test/web/render-app";
import { stubMobileViewport } from "../../../../test/web/viewport";
import { type Category, categoryColors } from "./lib/categories";

let api: ReturnType<typeof fakeApi>;

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

beforeEach(() => {
  api = fakeApi();
  fetchMock.mockImplementation(api.fetch);
});

const leisure = category({ id: "category-2", name: "Lazer", color: "purple" });
const saves = () => api.requests.filter(({ method }) => method !== "GET");
const nameField = () => screen.getByRole("textbox", { name: "Nome" });
const swatch = (name: string) => screen.getByRole("radio", { name });
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

async function open(categories: Category[] = [category(), leisure]) {
  api.categories = categories;
  const user = renderApp("/categories");
  await screen.findByRole("heading", { level: 1 });
  await waitFor(() =>
    expect(screen.queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument(),
  );
  return user;
}

async function openNew(categories?: Category[]) {
  const user = await open(categories);
  await user.click(screen.getByRole("button", { name: "Nova categoria" }));
  await screen.findByRole("dialog", { name: "Nova categoria" });
  return user;
}

async function openEdit() {
  const user = await open();
  await user.click(screen.getByRole("button", { name: "Lazer" }));
  await screen.findByRole("dialog", { name: "Lazer" });
  return user;
}

describe("categories list", () => {
  it("shows each category and how many there are", async () => {
    await open();

    const table = screen.getByRole("table");
    expect(within(table).getByRole("button", { name: "Mercado" })).toBeInTheDocument();
    expect(within(table).getByRole("button", { name: "Lazer" })).toBeInTheDocument();
    expect(screen.getByText("1 a 2 de 2 categorias")).toBeInTheDocument();
  });

  it("counts a single one in the singular", async () => {
    await open([category()]);

    expect(screen.getByText("1 a 1 de 1 categoria")).toBeInTheDocument();
  });

  it("invites to create the first one", async () => {
    const user = await open([]);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Nenhuma categoria ainda");

    await user.click(screen.getByRole("button", { name: "Nova categoria" }));
    await user.type(await screen.findByRole("textbox", { name: "Nome" }), "Casa");
    await user.click(screen.getByRole("button", { name: "Criar categoria" }));

    await closed();
    expect(screen.getByRole("button", { name: "Casa" })).toBeInTheDocument();
  });

  it("offers to try again when the list does not load", async () => {
    api.fail("GET /api/categories", 400);
    const user = await open();
    api.responses.clear();

    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByRole("button", { name: "Lazer" })).toBeInTheDocument();
  });

  it("shows how many transactions each one has", async () => {
    await open([category({ transactionCount: 12 }), leisure]);

    const cells = (name: string) =>
      within(screen.getByRole("button", { name }).closest("tr") as HTMLElement)
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(cells("Mercado")[1]).toBe("12");
    expect(cells("Lazer")[1]).toBe("0");
  });

  it("tells it under each name on mobile", async () => {
    stubMobileViewport();
    await open([
      category({ transactionCount: 12 }),
      leisure,
      category({ id: "category-3", name: "Casa", transactionCount: 1 }),
    ]);

    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Mercado12 lançamentos",
      "LazerNenhum lançamento",
      "Casa1 lançamento",
    ]);
  });

  it("shows items on mobile, with a button that has only an icon", async () => {
    stubMobileViewport();
    const user = await openNew();

    await user.type(nameField(), "Casa");
    await user.click(screen.getByRole("button", { name: "Criar categoria" }));

    await closed();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toContain(
      "CasaNenhum lançamento",
    );
    expect(screen.getByRole("button", { name: "Nova categoria" })).toHaveTextContent("");
  });
});

describe("new category", () => {
  const taken = (color: Category["color"], index: number) =>
    category({ id: `category-${index}`, name: `Categoria ${index}`, color });

  it.each<[string, Category["color"][], string]>([
    ["the first one when none is used", [], "Azul"],
    ["the first one that no category has", ["blue", "pink", "blue"], "Amarelo"],
    ["the one that the fewest have", [...categoryColors, "blue"], "Rosa"],
  ])("starts with %s", async (_, used, name) => {
    await openNew(used.map(taken));

    expect(swatch(name)).toBeChecked();
  });

  it("keeps the color it started with when the list is loaded again", async () => {
    api.respond("POST /api/categories", () => {
      api.categories = [...api.categories, category({ id: "3", name: "Casa", color: "blue" })];
      return Response.json({ error: { code: "CATEGORY_NAME_TAKEN" } }, { status: 409 });
    });
    const user = await openNew();
    await user.type(nameField(), "Casa");

    await user.click(screen.getByRole("button", { name: "Criar categoria" }));

    expect(await screen.findByRole("button", { name: "Casa", hidden: true })).toBeInTheDocument();
    expect(swatch("Azul")).toBeChecked();
  });

  it("counts the one created just before", async () => {
    const user = await openNew();
    await user.type(nameField(), "Casa{Enter}");
    await closed();

    await user.click(screen.getByRole("button", { name: "Nova categoria" }));

    expect(await screen.findByRole("radio", { name: "Amarelo" })).toBeChecked();
  });

  it("is created with that color unless another is chosen", async () => {
    const user = await openNew();
    expect(swatch("Azul")).toBeChecked();

    await user.type(nameField(), "Casa");
    await user.click(screen.getByRole("button", { name: "Criar categoria" }));

    await closed();
    expect(saves()).toEqual([
      {
        method: "POST",
        path: "/api/categories",
        body: { name: "Casa", color: "blue", commitment: false },
      },
    ]);
  });

  it("offers eighteen colors, each with its own name", async () => {
    await openNew();

    const names = screen.getAllByRole("radio").map((radio) => radio.getAttribute("aria-label"));
    expect(names).toHaveLength(18);
    expect(new Set(names).size).toBe(18);
  });

  it("is created with the chosen color", async () => {
    const user = await openNew();

    await user.type(nameField(), "Casa");
    await user.click(swatch("Laranja"));
    await user.click(screen.getByRole("button", { name: "Criar categoria" }));

    await closed();
    expect(saves()[0]?.body).toEqual({ name: "Casa", color: "orange", commitment: false });
  });

  it.each([
    ["CATEGORY_NAME_TAKEN", 409, "Já existe uma categoria com esse nome. Use outro."],
    ["INTERNAL_ERROR", 500, "O que você digitou continua aqui. Tente de novo."],
  ])("explains %s and keeps what was typed", async (code, status, message) => {
    api.fail("POST /api/categories", status, code);
    const user = await openNew();
    await user.type(nameField(), "Casa");
    await user.click(swatch("Laranja"));

    await user.click(screen.getByRole("button", { name: "Criar categoria" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(nameField()).toHaveValue("Casa");
    expect(swatch("Laranja")).toBeChecked();
  });

  it.each([
    ["name", "Digite um nome para a categoria."],
    ["color", "O que você digitou continua aqui. Tente de novo."],
  ])("explains a refused %s", async (path, message) => {
    api.respond("POST /api/categories", () =>
      Response.json(
        { error: { code: "VALIDATION_ERROR", issues: [{ path, message: "Invalid" }] } },
        { status: 400 },
      ),
    );
    const user = await openNew();
    await user.type(nameField(), "Casa");

    await user.click(screen.getByRole("button", { name: "Criar categoria" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it.each(waysToDismiss)("starts empty after being closed with %s", async (_, dismiss) => {
    api.fail("POST /api/categories", 409, "CATEGORY_NAME_TAKEN");
    const user = await openNew();
    await user.type(nameField(), "Casa");
    await user.click(screen.getByRole("button", { name: "Criar categoria" }));
    await screen.findByRole("alert");

    await dismiss(user);
    await closed();
    await user.click(screen.getByRole("button", { name: "Nova categoria" }));

    expect(await screen.findByRole("textbox", { name: "Nome" })).toHaveValue("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each(waysToDismiss)("does not close with %s while it saves", async (_, dismiss) => {
    api.respond("POST /api/categories", () => new Promise<Response>(() => {}));
    const user = await openNew();
    await user.type(nameField(), "Casa");
    await user.click(screen.getByRole("button", { name: "Criar categoria" }));

    await dismiss(user);
    await user.type(nameField(), "{Enter}");

    expect(screen.getByRole("dialog", { name: "Nova categoria" })).toBeInTheDocument();
    expect(saves()).toHaveLength(1);
  });
});

describe("commitment switch", () => {
  const commitment = () => screen.getByRole("switch", { name: "É compromisso" });

  it("is off in a new category, and marks it when turned on", async () => {
    const user = await openNew();
    expect(commitment()).not.toBeChecked();

    await user.type(nameField(), "Moradia");
    await user.click(commitment());
    await user.click(screen.getByRole("button", { name: "Criar categoria" }));

    await closed();
    expect(saves()[0]?.body).toEqual({ name: "Moradia", color: "blue", commitment: true });
  });

  it("opens as the category is, and takes the mark away", async () => {
    const user = await open([category({ name: "Moradia", commitment: true })]);
    await user.click(screen.getByRole("button", { name: "Moradia" }));
    await screen.findByRole("dialog", { name: "Moradia" });
    expect(commitment()).toBeChecked();

    await user.click(commitment());
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    await closed();
    expect(saves()[0]?.body).toMatchObject({ commitment: false });
  });
});

describe("edit category", () => {
  it("opens with its name and color, and saves the changes", async () => {
    const user = await openEdit();
    expect(nameField()).toHaveValue("Lazer");
    expect(swatch("Roxo")).toBeChecked();

    await user.clear(nameField());
    await user.type(nameField(), "Diversão");
    await user.click(swatch("Verde-água"));
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    await closed();
    expect(saves()).toEqual([
      {
        method: "PATCH",
        path: "/api/categories/category-2",
        body: { name: "Diversão", color: "teal", commitment: false },
      },
    ]);
    expect(screen.getByRole("button", { name: "Diversão" })).toBeInTheDocument();
  });

  it("starts empty when a new one is opened after it", async () => {
    const user = await openEdit();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await closed();

    await user.click(screen.getByRole("button", { name: "Nova categoria" }));

    expect(await screen.findByRole("textbox", { name: "Nome" })).toHaveValue("");
    expect(swatch("Azul")).toBeChecked();
  });

  it("says when the category no longer exists", async () => {
    api.fail("PATCH /api/categories/category-2", 404, "NOT_FOUND");
    const user = await openEdit();

    await user.click(screen.getByRole("button", { name: "Salvar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Essa categoria não existe mais.");
  });
});

describe("delete category", () => {
  async function openDelete() {
    const user = await openEdit();
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    return { user, dialog: await screen.findByRole("dialog", { name: "Excluir Lazer?" }) };
  }

  it("asks first, then removes it and closes both", async () => {
    const { user, dialog } = await openDelete();
    expect(saves()).toEqual([]);

    await user.click(within(dialog).getByRole("button", { name: "Excluir" }));

    await closed();
    expect(saves()).toEqual([
      { method: "DELETE", path: "/api/categories/category-2", body: undefined },
    ]);
    expect(screen.queryByRole("button", { name: "Lazer" })).not.toBeInTheDocument();
    expect(screen.getByText("1 a 1 de 1 categoria")).toBeInTheDocument();
  });

  it("keeps the category and the panel when cancelled", async () => {
    const { user, dialog } = await openDelete();

    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Excluir Lazer?" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("dialog", { name: "Lazer" })).toBeInTheDocument();
    expect(saves()).toEqual([]);
  });

  it.each([
    ["NOT_FOUND", 404, "Essa categoria não existe mais. Feche e confira a lista."],
    ["INTERNAL_ERROR", 500, "Não foi possível concluir a operação. Tente novamente."],
  ])("explains %s and stays open", async (code, status, message) => {
    api.fail("DELETE /api/categories/category-2", status, code);
    const { user, dialog } = await openDelete();

    await user.click(within(dialog).getByRole("button", { name: "Excluir" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(message);
  });

  it("does not close while it deletes", async () => {
    api.respond("DELETE /api/categories/category-2", () => new Promise<Response>(() => {}));
    const { user, dialog } = await openDelete();
    await user.click(within(dialog).getByRole("button", { name: "Excluir" }));

    await user.keyboard("{Escape}");

    expect(screen.getByRole("dialog", { name: "Excluir Lazer?" })).toBeInTheDocument();
  });
});

describe("delete category in use", () => {
  const market = category({ transactionCount: 4 });

  async function openDelete(transactionCount = 17, ruleCount = 0) {
    const user = await open([market, category({ ...leisure, transactionCount, ruleCount })]);
    await user.click(screen.getByRole("button", { name: "Lazer" }));
    await user.click(await screen.findByRole("button", { name: "Excluir" }));
    return { user, dialog: await screen.findByRole("dialog", { name: "Excluir Lazer?" }) };
  }

  const confirm = () => screen.getByRole("button", { name: "Excluir e mover" });
  async function moveTo(user: UserEvent, option: string) {
    await user.click(screen.getByRole("combobox", { name: "Mover para" }));
    await user.click(await screen.findByRole("option", { name: option }));
  }

  it.each([
    [17, "17 lançamentos usam esta categoria."],
    [1, "1 lançamento usa esta categoria."],
  ])("says how many use it: %i", async (count, text) => {
    const { dialog } = await openDelete(count);

    expect(dialog).toHaveAccessibleDescription(text);
  });

  it.each([
    ["Mercado", "category-1"],
    ["Sem categoria", "none"],
  ])("moves them to %s", async (option, destination) => {
    const { user } = await openDelete();
    expect(confirm()).toBeDisabled();

    await moveTo(user, option);
    await user.click(confirm());

    await closed();
    expect(saves()).toEqual([
      {
        method: "DELETE",
        path: `/api/categories/category-2?moveTo=${destination}`,
        body: undefined,
      },
    ]);
    expect(screen.queryByRole("button", { name: "Lazer" })).not.toBeInTheDocument();
  });

  it.each([
    [2, 1, "2 lançamentos e 1 regra usam esta categoria."],
    [0, 1, "1 regra usa esta categoria."],
    [0, 3, "3 regras usam esta categoria."],
    [1, 2, "1 lançamento e 2 regras usam esta categoria."],
  ])("counts the rules too: %i and %i", async (transactionCount, ruleCount, text) => {
    const { dialog } = await openDelete(transactionCount, ruleCount);

    expect(dialog).toHaveAccessibleDescription(text);
    expect(confirm()).toBeDisabled();
  });

  it.each([
    [1, "A regra desta categoria será excluída."],
    [3, "As 3 regras desta categoria serão excluídas."],
  ])("warns that %i rules go away without a category to take them", async (ruleCount, warning) => {
    const { user, dialog } = await openDelete(2, ruleCount);
    expect(within(dialog).queryByText(warning)).not.toBeInTheDocument();

    await moveTo(user, "Sem categoria");
    expect(within(dialog).getByText(warning)).toBeInTheDocument();

    await moveTo(user, "Mercado");
    expect(within(dialog).queryByText(warning)).not.toBeInTheDocument();
  });

  it("does not warn about rules it does not have", async () => {
    const { user, dialog } = await openDelete(2);

    await moveTo(user, "Sem categoria");

    expect(within(dialog).queryByText(/desta categoria/)).not.toBeInTheDocument();
  });

  it("does not offer to move to itself", async () => {
    const { user } = await openDelete();

    await user.click(screen.getByRole("combobox", { name: "Mover para" }));

    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["Sem categoria", "Mercado"]);
  });

  it("forgets the destination after being closed", async () => {
    const { user, dialog } = await openDelete();
    await moveTo(user, "Mercado");

    await user.click(within(dialog).getByRole("button", { name: "Fechar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Excluir Lazer?" })).not.toBeInTheDocument(),
    );
    await user.click(screen.getByRole("button", { name: "Excluir" }));

    expect(await screen.findByRole("combobox", { name: "Mover para" })).toHaveTextContent(
      "Escolha uma categoria",
    );
    expect(saves()).toEqual([]);
  });

  it("asks where to move them when the category got transactions meanwhile", async () => {
    api.respond("DELETE /api/categories/category-2", () => {
      api.categories = [market, category({ ...leisure, transactionCount: 2 })];
      return Response.json({ error: { code: "CATEGORY_IN_USE" } }, { status: 409 });
    });
    const { user, dialog } = await openDelete(0);

    await user.click(within(dialog).getByRole("button", { name: "Excluir" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Esta categoria passou a ser usada. Escolha para onde mover o que a usa.",
    );
    expect(await within(dialog).findByRole("combobox", { name: "Mover para" })).toBeInTheDocument();
    expect(dialog).toHaveAccessibleDescription("2 lançamentos usam esta categoria.");
  });

  it("asks for another destination when the chosen one is gone", async () => {
    api.respond("DELETE /api/categories/category-2", () => {
      api.categories = [category({ ...leisure, transactionCount: 17 })];
      return Response.json({ error: { code: "DESTINATION_NOT_FOUND" } }, { status: 404 });
    });
    const { user, dialog } = await openDelete();
    await moveTo(user, "Mercado");

    await user.click(confirm());

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "A categoria de destino não existe mais. Escolha outra.",
    );
    await waitFor(() => expect(confirm()).toBeDisabled());
    expect(screen.getByRole("combobox", { name: "Mover para" })).toHaveTextContent(
      "Escolha uma categoria",
    );
  });

  it("asks in a drawer on mobile", async () => {
    stubMobileViewport();
    const { user } = await openDelete();

    await moveTo(user, "Mercado");
    await user.click(confirm());

    await closed();
    expect(saves()[0]?.path).toBe("/api/categories/category-2?moveTo=category-1");
  });
});
