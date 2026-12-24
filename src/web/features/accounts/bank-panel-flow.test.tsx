import { act, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/global/lib/query-client";
import { accountsApi } from "../../../../test/web/accounts-api";
import { bank, overview } from "../../../../test/web/accounts-fixtures";
import { openAccounts, waysToDismiss } from "../../../../test/web/accounts-screen";
import { renderApp } from "../../../../test/web/render-app";
import { stubMobileViewport } from "../../../../test/web/viewport";
import { type AccountsOverview, accountsQueryKey } from "./lib/accounts";

let api: ReturnType<typeof accountsApi>;

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

beforeEach(() => {
  api = accountsApi();
  fetchMock.mockImplementation(api.fetch);
});

const open = (data?: AccountsOverview) => openAccounts(api, data);

describe("bank panel flow", () => {
  const itemId = "22222222-2222-4222-8222-222222222222";
  const saves = () => api.requests.filter(({ path }) => path.startsWith("/api/accounts/banks"));
  const field = (name: string) => screen.getByRole("textbox", { name });

  async function openAdd(data?: AccountsOverview) {
    const user = await open(data);
    await user.click(screen.getByRole("button", { name: "Adicionar banco" }));
    await screen.findByRole("dialog", { name: "Adicionar banco" });
    return user;
  }

  async function openEdit(data?: AccountsOverview) {
    const user = await open(data);
    await user.click(screen.getByRole("button", { name: "Banco Exemplo" }));
    await screen.findByRole("dialog", { name: "Banco Exemplo" });
    return user;
  }

  async function fill(user: Awaited<ReturnType<typeof open>>) {
    await user.type(field("Nome do banco"), "Banco Modelo");
    await user.type(field("ID da conexão"), itemId);
    await user.click(screen.getByRole("button", { name: "Adicionar" }));
  }

  it("adds the first bank and closes", async () => {
    const user = await openAdd(overview({ banks: [] }));
    expect(screen.getByText("Copie no Meu Pluggy, em Acesso à API.")).toBeInTheDocument();
    api.overview = overview({ banks: [bank({ name: "Banco Modelo" })] });

    await fill(user);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(saves()).toEqual([
      { method: "POST", path: "/api/accounts/banks", body: { name: "Banco Modelo", itemId } },
    ]);
    expect(screen.getByRole("region", { name: "Banco Modelo" })).toBeInTheDocument();
  });

  it("keeps the connection ID out of the address and of the browser storage", async () => {
    api.fail("POST /api/accounts/banks", 422, "BANK_ITEM_NOT_FOUND");
    const user = await openAdd();

    await fill(user);
    await screen.findByRole("alert");

    expect(window.location.href).not.toContain(itemId);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain(itemId);
  });

  it.each([
    ["BANK_ITEM_NOT_FOUND", 422, "Não encontramos essa conexão. Confira o ID no Meu Pluggy."],
    [
      "BANK_ITEM_EXPIRED",
      422,
      "A autorização dessa conexão venceu. Renove no Meu Pluggy e tente de novo.",
    ],
    ["BANK_ALREADY_ADDED", 409, "Essa conexão já está cadastrada."],
    ["BANK_LIMIT_REACHED", 409, "O limite é de 20 bancos ativos. Desative um para continuar."],
    ["PLUGGY_UNAVAILABLE", 502, "A Pluggy não respondeu. Tente de novo em alguns minutos."],
    ["PLUGGY_NOT_CONFIGURED", 409, "A conexão com a Pluggy não está configurada."],
  ])("explains %s and keeps what was typed", async (code, status, message) => {
    api.fail("POST /api/accounts/banks", status, code);
    const user = await openAdd();

    await fill(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(field("ID da conexão")).toHaveValue(itemId);
  });

  it("asks to check a connection ID in the wrong format", async () => {
    api.respond("POST /api/accounts/banks", () =>
      Response.json(
        { error: { code: "VALIDATION_ERROR", issues: [{ path: "itemId", message: "Invalid" }] } },
        { status: 400 },
      ),
    );
    const user = await openAdd();

    await fill(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Confira o ID no Meu Pluggy.");
  });

  it.each(waysToDismiss)(
    "closes with %s, forgetting what was typed and the error",
    async (_, dismiss) => {
      api.fail("POST /api/accounts/banks", 422, "BANK_ITEM_NOT_FOUND");
      const user = await openAdd();
      await fill(user);
      await screen.findByRole("alert");

      await dismiss(user);
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      await user.click(screen.getByRole("button", { name: "Adicionar banco" }));

      expect(await screen.findByRole("textbox", { name: "Nome do banco" })).toHaveValue("");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    },
  );

  it.each(waysToDismiss)("does not close with %s while it saves", async (_, dismiss) => {
    api.respond("POST /api/accounts/banks", () => new Promise<Response>(() => {}));
    const user = await openAdd();
    await fill(user);

    await dismiss(user);

    expect(screen.getByRole("dialog", { name: "Adicionar banco" })).toBeInTheDocument();
  });

  it("edits the name and turns the bank off", async () => {
    const user = await openEdit();
    expect(field("ID da conexão")).toHaveValue("11111111-1111-4111-8111-111111111111");
    expect(screen.getByText(/Troque só se o ID deste banco mudou/)).toBeInTheDocument();

    await user.clear(field("Nome do banco"));
    await user.type(field("Nome do banco"), "Banco Atualizado");
    await user.click(screen.getByRole("switch", { name: "Banco ativo" }));
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(saves()).toEqual([
      {
        method: "PATCH",
        path: "/api/accounts/banks/bank-1",
        body: {
          name: "Banco Atualizado",
          itemId: "11111111-1111-4111-8111-111111111111",
          active: false,
        },
      },
    ]);
  });

  it("keeps its fields when the list is replaced while it is open", async () => {
    const queryClient = createQueryClient();
    const user = renderApp("/accounts", queryClient);
    await user.click(await screen.findByRole("button", { name: "Banco Exemplo" }));
    const active = await screen.findByRole("switch", { name: "Banco ativo" });

    act(() => {
      queryClient.setQueryData(
        accountsQueryKey,
        overview({ banks: [bank({ name: "Banco Atualizado", active: false })] }),
      );
    });

    await waitFor(() => expect(screen.getByText(/Desativado/)).toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "Banco Exemplo" })).toBeInTheDocument();
    expect(active).toBeChecked();
  });

  it("starts empty after a bank was edited", async () => {
    const user = await openEdit();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Adicionar banco" }));

    expect(await screen.findByRole("textbox", { name: "Nome do banco" })).toHaveValue("");
  });

  it("is a drawer on mobile", async () => {
    stubMobileViewport();
    const user = await openAdd();

    await fill(user);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(saves()).toHaveLength(1);
  });

  it("cannot add a bank without the connection to Pluggy", async () => {
    await open(overview({ canSync: false }));

    expect(screen.queryByRole("button", { name: "Adicionar banco" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Banco Exemplo" })).toBeInTheDocument();
  });
});
