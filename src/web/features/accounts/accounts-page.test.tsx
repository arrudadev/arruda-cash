import { act, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/global/lib/query-client";
import { accountsApi } from "../../../../test/web/accounts-api";
import { account, bank, overview } from "../../../../test/web/accounts-fixtures";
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

async function open(data?: AccountsOverview) {
  if (data) {
    api.overview = data;
  }
  const user = renderApp("/accounts");
  await screen.findByRole("heading", { level: 1 });
  await waitFor(() =>
    expect(screen.queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument(),
  );
  return user;
}

const main = () => within(screen.getByRole("main"));
const bankCard = (name: string) => within(screen.getByRole("region", { name }));
const toggle = (name: string) =>
  screen.getByRole("switch", { name: new RegExp(`^Sincronizar ${name},`) });
const row = (name: string) => {
  const item = toggle(name).closest("li");
  if (!item) {
    throw new Error(`No row for ${name}`);
  }
  return item;
};
const syncRequests = () => api.requests.filter(({ path }) => path === "/api/accounts/sync");

describe("accounts page", () => {
  it("shows gray blocks while loading", async () => {
    api.respond("GET /api/accounts", () => new Promise<Response>(() => {}));
    renderApp("/accounts");

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Bancos e cartões");
    expect(main().getByRole("status", { name: "Carregando" })).toBeInTheDocument();
    expect(main().getByText(/Escolha de quais contas/)).toBeInTheDocument();
  });

  it("offers to try again when it cannot load", async () => {
    api.fail("GET /api/accounts", 400);
    const user = await open();

    expect(await screen.findByText("Não foi possível carregar")).toBeInTheDocument();
    api.responses.clear();
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByRole("region", { name: "Banco Exemplo" })).toBeInTheDocument();
  });

  it("explains that the app has no credentials for who cannot synchronize", async () => {
    await open(overview({ canSync: false, banks: [] }));

    expect(
      main().getByText("A conexão com a Pluggy não está configurada para este usuário."),
    ).toBeInTheDocument();
    expect(main().getByRole("link", { name: "Abrir o Meu Pluggy" })).toHaveAttribute(
      "href",
      "https://meu.pluggy.ai",
    );
    expect(main().queryByRole("button")).not.toBeInTheDocument();
  });

  it("describes the banks and accounts and when they were synchronized", async () => {
    await open();

    expect(main().getByText(/^Sincronizado hoje às \d+h\d{2}$/)).toBeInTheDocument();
    expect(main().getByRole("button", { name: "Sincronizar" })).toBeEnabled();
    expect(bankCard("Banco Exemplo").getByText("2 de 3 sincronizando")).toBeInTheDocument();
    expect(row("Cartão 0000")).toHaveTextContent("Cartão de crédito, final 0000");
    expect(row("Poupança")).toHaveTextContent("Não sincroniza");
    expect(row("Conta corrente")).not.toHaveTextContent("Não sincroniza");
    expect(toggle("Conta corrente")).toBeChecked();
    expect(toggle("Poupança")).not.toBeChecked();
    expect(screen.getByText(/Para incluir outro banco/)).toBeInTheDocument();
  });

  it("shows the name the user gave to an account", async () => {
    await open(
      overview({
        banks: [bank({ accounts: [account({ displayName: "Dia a dia", lastDigits: null })] })],
      }),
    );

    expect(row("Dia a dia")).toHaveTextContent("Dia a diaConta corrente");
  });

  it("neither offers to synchronize nor to add a bank to who cannot", async () => {
    await open(overview({ canSync: false }));

    expect(main().queryByRole("button", { name: /Sincronizar/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Para incluir outro banco/)).not.toBeInTheDocument();
  });

  describe("first choice", () => {
    const firstChoice = (enabled: boolean[]) =>
      overview({
        firstChoice: true,
        banks: [
          bank({
            accounts: enabled.map((syncEnabled, index) =>
              account({ id: `${index}`, originalName: `Conta ${index}`, syncEnabled }),
            ),
          }),
          bank({ id: "bank-2", name: "Banco Modelo", accounts: [account({ id: "other" })] }),
        ],
      });

    it("says what was found and counts the accounts that will synchronize", async () => {
      await open(firstChoice([true, true, false]));

      expect(main().getByText(/Você pode mudar depois/)).toBeInTheDocument();
      expect(main().getByText("Encontramos 4 contas em 2 bancos")).toBeInTheDocument();
      expect(main().getByText("Nada é importado antes de você escolher.")).toBeInTheDocument();
      expect(bankCard("Banco Exemplo").getByText("3 contas encontradas")).toBeInTheDocument();
      expect(bankCard("Banco Modelo").getByText("1 conta encontrada")).toBeInTheDocument();
      expect(main().getByRole("button", { name: "Sincronizar 3 contas" })).toBeInTheDocument();
      expect(screen.queryByText("Não sincroniza")).not.toBeInTheDocument();
      expect(screen.queryByText(/^Sincronizado/)).not.toBeInTheDocument();
    });

    it.each([
      [[false], "Sincronizar 1 conta"],
      [[], "Sincronizar 1 conta"],
    ])("labels the button by what is turned on: %j", async (enabled, label) => {
      await open(firstChoice(enabled));

      expect(main().getByRole("button", { name: label })).toBeInTheDocument();
    });

    it("only says synchronize when nothing is turned on", async () => {
      await open(
        overview({
          firstChoice: true,
          banks: [bank({ accounts: [account({ syncEnabled: false })] })],
        }),
      );

      expect(main().getByRole("button", { name: "Sincronizar" })).toBeInTheDocument();
      expect(main().getByText("Encontramos 1 conta em 1 banco")).toBeInTheDocument();
    });

    it("keeps the button above the bottom bar on mobile", async () => {
      stubMobileViewport();
      await open(firstChoice([true]));

      expect(main().getByRole("button", { name: "Sincronizar 2 contas" })).toBeInTheDocument();
    });
  });

  it.each([
    ["a checking account", "checking", "A Conta digital está desligada até você ativar."],
    ["a card", "credit_card", "O Conta digital está desligado até você ativar."],
  ] as const)("points out %s that is new", async (_, type, description) => {
    const added = account({
      id: "new",
      originalName: "Conta digital",
      type,
      syncEnabled: false,
      isNew: true,
    });
    await open(overview({ banks: [bank({ name: "Banco Modelo", accounts: [added] })] }));

    expect(main().getByText("1 conta nova no Banco Modelo")).toBeInTheDocument();
    expect(main().getByText(description)).toBeInTheDocument();
  });

  it("counts several new accounts, and is shorter about one on mobile", async () => {
    const added = (id: string) => account({ id, syncEnabled: false, isNew: true });
    await open(overview({ banks: [bank({ accounts: [added("a"), added("b")] })] }));

    expect(main().getByText("2 contas novas")).toBeInTheDocument();
    expect(main().getByText("Estão desligadas até você ativar.")).toBeInTheDocument();
  });

  it("does not repeat the name of a new account on mobile", async () => {
    stubMobileViewport();
    await open(overview({ banks: [bank({ accounts: [account({ isNew: true })] })] }));

    expect(main().getByText("Está desligada até você ativar.")).toBeInTheDocument();
  });

  it.each([
    ["expired", "A autorização venceu. Renove no Meu Pluggy.", 1],
    ["failed", "Não foi possível atualizar este banco.", 0],
  ] as const)("tells that the bank %s", async (status, text, links) => {
    await open(overview({ banks: [bank({ status })] }));

    const card = bankCard("Banco Exemplo");
    expect(card.getByText(text)).toBeInTheDocument();
    expect(card.queryAllByRole("link", { name: "Abrir o Meu Pluggy" })).toHaveLength(links);
    expect(toggle("Conta corrente")).toBeEnabled();
  });

  it("offers to renew at the end of the card on mobile", async () => {
    stubMobileViewport();
    await open(overview({ banks: [bank({ status: "expired" })] }));

    expect(
      bankCard("Banco Exemplo").getByRole("link", { name: "Abrir o Meu Pluggy" }),
    ).toBeInTheDocument();
  });

  it("disables the accounts of an inactive bank", async () => {
    await open(overview({ banks: [bank({ active: false, status: "expired" })] }));

    expect(
      bankCard("Banco Exemplo").getByText("Desativado. O que já entrou continua."),
    ).toBeInTheDocument();
    expect(toggle("Conta corrente")).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByText(/autorização venceu/)).not.toBeInTheDocument();
  });

  it.each([
    ["desktop", false],
    ["mobile", true],
  ])("keeps a missing account out of the counts on %s", async (_, mobile) => {
    if (mobile) {
      stubMobileViewport();
    }
    const gone = account({ id: "gone", originalName: "Antiga", isMissing: true });
    await open(overview({ banks: [bank({ accounts: [account(), gone] })] }));

    expect(bankCard("Banco Exemplo").getByText("1 de 1 sincronizando")).toBeInTheDocument();
    expect(row("Antiga")).toHaveTextContent("Não encontrada no banco");
    expect(toggle("Antiga")).toHaveAttribute("aria-disabled", "true");
  });

  it("turns an account on at once and saves it", async () => {
    const user = await open();
    api.respond("PATCH /api/accounts/account-3", () => new Promise<Response>(() => {}));

    await user.click(toggle("Poupança"));

    expect(toggle("Poupança")).toBeChecked();
    expect(bankCard("Banco Exemplo").getByText("3 de 3 sincronizando")).toBeInTheDocument();
    expect(api.requests).toContainEqual({
      method: "PATCH",
      path: "/api/accounts/account-3",
      body: { syncEnabled: true },
    });
  });

  it("puts the switch back and says so when saving fails", async () => {
    const user = await open();
    api.fail("PATCH /api/accounts/account-1", 500);

    await user.click(toggle("Conta corrente"));

    expect(await screen.findByText("Não foi possível salvar. Tente de novo.")).toBeInTheDocument();
    expect(toggle("Conta corrente")).toBeChecked();
  });

  it("synchronizes and shows the new list", async () => {
    let answer: (response: Response) => void = () => {};
    api.respond(
      "POST /api/accounts/sync",
      () => new Promise<Response>((resolve) => (answer = resolve)),
    );
    const user = await open();

    await user.click(main().getByRole("button", { name: "Sincronizar" }));
    expect(main().getByRole("button", { name: "Sincronizar" })).toBeDisabled();
    answer(Response.json(overview({ banks: [bank({ name: "Banco Atualizado" })] })));

    expect(await screen.findByRole("region", { name: "Banco Atualizado" })).toBeInTheDocument();
  });

  it("says why it could not synchronize and loads the list again", async () => {
    const user = await open();
    api.fail("POST /api/accounts/sync", 502, "PLUGGY_UNAVAILABLE");
    api.overview = overview({ banks: [bank({ name: "Banco Recarregado" })] });

    await user.click(main().getByRole("button", { name: "Sincronizar" }));

    expect(
      await screen.findByText("A Pluggy não respondeu. Tente de novo em alguns minutos."),
    ).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Banco Recarregado" })).toBeInTheDocument();
  });

  it("has an icon button to synchronize on mobile", async () => {
    stubMobileViewport();
    const user = await open();

    await user.click(main().getByRole("button", { name: "Sincronizar" }));

    await waitFor(() => expect(syncRequests()).toHaveLength(1));
    expect(screen.queryByText(/^Sincronizado/)).not.toBeInTheDocument();
  });

  it("does not bring the data back after the cache is dropped", async () => {
    let answer: (response: Response) => void = () => {};
    api.respond(
      "POST /api/accounts/sync",
      () => new Promise<Response>((resolve) => (answer = resolve)),
    );
    const queryClient = createQueryClient();
    const user = renderApp("/accounts", queryClient);
    await user.click(await screen.findByRole("button", { name: "Sincronizar" }));

    queryClient.removeQueries({ queryKey: accountsQueryKey });
    answer(Response.json(overview()));

    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(queryClient.getQueryData(accountsQueryKey)).toBeUndefined();
  });
});

describe("account panel", () => {
  async function openPanel(name: string, data?: AccountsOverview) {
    const user = await open(data);
    await user.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
    return { user, panel: within(await screen.findByRole("dialog", { name })) };
  }

  const patches = () => api.requests.filter(({ method }) => method === "PATCH");

  it("describes the account and saves its name and synchronization", async () => {
    const { user, panel } = await openPanel("Cartão 0000");

    expect(panel.getByText("Banco Exemplo, cartão de crédito, final 0000")).toBeInTheDocument();
    expect(panel.getByText("Sem nome, volta a ser Cartão 0000.")).toBeInTheDocument();
    const name = panel.getByRole("textbox", { name: "Nome no app" });
    expect(name).toHaveValue("");
    await user.type(name, "Cartão do dia a dia");
    await user.click(panel.getByRole("switch", { name: "Sincronizar lançamentos" }));
    api.overview = overview({ banks: [bank({ name: "Banco Atualizado" })] });
    await user.click(panel.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(patches()).toEqual([
      {
        method: "PATCH",
        path: "/api/accounts/account-2",
        body: { displayName: "Cartão do dia a dia", syncEnabled: false },
      },
    ]);
    expect(screen.getByRole("region", { name: "Banco Atualizado" })).toBeInTheDocument();
  });

  it("keeps its fields when the list is replaced while it is open", async () => {
    const queryClient = createQueryClient();
    const user = renderApp("/accounts", queryClient);
    await user.click(await screen.findByRole("button", { name: /^Cartão 0000/ }));
    const toggleSync = await screen.findByRole("switch", { name: "Sincronizar lançamentos" });

    act(() => {
      queryClient.setQueryData(
        accountsQueryKey,
        overview({
          banks: [
            bank({
              accounts: [
                account({ id: "account-2", originalName: "Outro nome", syncEnabled: false }),
              ],
            }),
          ],
        }),
      );
    });
    await waitFor(() => expect(screen.getAllByRole("switch", { hidden: true })).toHaveLength(2));

    expect(screen.getByRole("dialog", { name: "Cartão 0000" })).toBeInTheDocument();
    expect(toggleSync).toBeChecked();
  });

  it("does not open when the switch of the row is used", async () => {
    const user = await open();

    await user.click(toggle("Conta corrente"));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("forgets what was typed when it is canceled", async () => {
    const { user, panel } = await openPanel("Conta corrente");
    await user.type(panel.getByRole("textbox", { name: "Nome no app" }), "Outro nome");

    await user.click(panel.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /^Conta corrente/ }));

    expect(await screen.findByRole("textbox", { name: "Nome no app" })).toHaveValue("");
    expect(patches()).toEqual([]);
  });

  it("stays open with what was typed when saving fails", async () => {
    api.fail("PATCH /api/accounts/account-1", 500);
    const { user, panel } = await openPanel("Conta corrente");
    await user.type(panel.getByRole("textbox", { name: "Nome no app" }), "Outro nome");

    await user.click(panel.getByRole("button", { name: "Salvar" }));

    const alert = await panel.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível salvar");
    expect(alert).toHaveTextContent("O que você digitou continua aqui. Tente de novo.");
    expect(panel.getByRole("textbox", { name: "Nome no app" })).toHaveValue("Outro nome");
  });

  it("is a drawer on mobile", async () => {
    stubMobileViewport();
    const { user, panel } = await openPanel("Poupança");

    await user.click(panel.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(patches()).toMatchObject([{ body: { displayName: "", syncEnabled: false } }]);
  });

  it("does not turn off the synchronization of an account that was not found", async () => {
    const gone = account({ originalName: "Antiga", isMissing: true });
    const { user, panel } = await openPanel(
      "Antiga",
      overview({ banks: [bank({ accounts: [gone] })] }),
    );

    expect(panel.getByRole("switch")).toHaveAttribute("aria-disabled", "true");
    await user.click(panel.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(patches()).toMatchObject([{ body: { displayName: "" } }]));
    expect(patches()[0]?.body).not.toHaveProperty("syncEnabled");
  });
});

describe("bank panel", () => {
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
