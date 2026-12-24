import { act, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/global/lib/query-client";
import { accountsApi } from "../../../../test/web/accounts-api";
import { account, bank, overview } from "../../../../test/web/accounts-fixtures";
import { openAccounts, toggle, waysToDismiss } from "../../../../test/web/accounts-screen";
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

describe("account panel flow", () => {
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

  it.each(waysToDismiss)(
    "closes with %s, forgetting what was typed and the error",
    async (_, dismiss) => {
      api.fail("PATCH /api/accounts/account-1", 500);
      const { user, panel } = await openPanel("Conta corrente");
      await user.type(panel.getByRole("textbox", { name: "Nome no app" }), "Outro nome");
      await user.click(panel.getByRole("button", { name: "Salvar" }));
      await panel.findByRole("alert");

      await dismiss(user);
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      await user.click(screen.getByRole("button", { name: /^Conta corrente/ }));

      expect(await screen.findByRole("textbox", { name: "Nome no app" })).toHaveValue("");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    },
  );

  it.each(waysToDismiss)("does not close with %s while it saves", async (_, dismiss) => {
    api.respond("PATCH /api/accounts/account-1", () => new Promise<Response>(() => {}));
    const { user, panel } = await openPanel("Conta corrente");
    await user.click(panel.getByRole("button", { name: "Salvar" }));

    await dismiss(user);

    expect(screen.getByRole("dialog", { name: "Conta corrente" })).toBeInTheDocument();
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
