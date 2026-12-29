import { act, screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installment } from "../../../../test/web/commitments-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderApp } from "../../../../test/web/render-app";
import { syncStatus } from "../../../../test/web/sync-fixtures";
import { transaction } from "../../../../test/web/transactions-fixtures";

let api: ReturnType<typeof fakeApi>;

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

const purchase = installment();
const bought = transaction({
  description: "Loja Exemplo",
  date: "2026-01-14",
  amountCents: -8990,
  installment: { number: 3, total: 10 },
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date(2026, 0, 20, 12));
  api = fakeApi();
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  act(() => {
    toast.dismiss();
  });
  vi.useRealTimers();
});

const main = () => within(screen.getByRole("main"));
const total = () => main().getByRole("region", { name: "Comprometido em janeiro" });
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
const goTo = (user: UserEvent, name: string) =>
  user.click(
    within(screen.getByRole("navigation", { name: "Menu lateral" })).getByRole("link", { name }),
  );

async function choose(user: UserEvent, field: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
}

/** Seen in the commitments first, so that they are already loaded when something changes elsewhere. */
async function openThenGoTo(page: string) {
  const user = renderApp("/commitments");
  await screen.findByRole("tab", { name: "Todos 1" });
  await goTo(user, page);
  return user;
}

async function openTransaction() {
  const user = await openThenGoTo("Lançamentos");
  await user.click(await screen.findByRole("button", { name: "Loja Exemplo" }));
  await screen.findByRole("dialog", { name: "Loja Exemplo" });
  return user;
}

describe("the installments after a transaction changes", () => {
  beforeEach(() => {
    api.installments = [purchase];
    api.transactions = [bought];
  });

  it("leave once it no longer counts", async () => {
    const user = await openTransaction();
    await user.click(screen.getByRole("switch", { name: "Contar nos totais" }));
    await choose(user, "Motivo", "Devolvido");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await closed();
    api.installments = [];

    await goTo(user, "Compromissos");

    expect(await screen.findByText("Nenhum compromisso ainda")).toBeInTheDocument();
  });

  it("take the new name", async () => {
    const user = await openTransaction();
    await user.type(screen.getByRole("textbox", { name: "Descrição" }), "Geladeira");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await closed();
    api.installments = [installment({ description: "Geladeira" })];

    await goTo(user, "Compromissos");

    expect(await main().findByText("Geladeira")).toBeInTheDocument();
  });

  it("come back once it is kept", async () => {
    api.installments = [];
    api.transactions = [{ ...bought, needsReview: true }];
    const user = renderApp("/commitments");
    await screen.findByText("Nenhum compromisso ainda");
    await goTo(user, "Lançamentos");
    await user.click(await screen.findByRole("button", { name: "Loja Exemplo" }));
    await user.click(await screen.findByRole("button", { name: "Manter" }));
    await closed();
    api.installments = [purchase];

    await goTo(user, "Compromissos");

    expect(await main().findByText("Loja Exemplo")).toBeInTheDocument();
  });

  it("follow a new rule", async () => {
    const user = await openThenGoTo("Categorias e regras");
    await user.click(await screen.findByRole("tab", { name: /^Regras/ }));
    await user.click(screen.getByRole("button", { name: "Nova regra" }));
    await user.type(
      await screen.findByRole("textbox", { name: "Quando a descrição contém" }),
      "loja exemplo",
    );
    await user.click(screen.getByRole("button", { name: "Não contar", pressed: false }));
    await choose(user, "Motivo", "Devolvido");
    await user.click(screen.getByRole("button", { name: "Criar regra" }));
    await closed();
    api.installments = [];

    await goTo(user, "Compromissos");

    expect(await screen.findByText("Nenhum compromisso ainda")).toBeInTheDocument();
  });

  it("appear at the end of a synchronization, on the page itself", async () => {
    api.installments = [];
    api.sync = syncStatus({ state: "running" });
    renderApp("/commitments");
    await screen.findByText("Nenhum compromisso ainda");
    await waitForWatch();
    api.installments = [purchase];
    api.sync = syncStatus({ added: 1 });

    await act(() => vi.advanceTimersByTimeAsync(3000));

    await waitForText("Loja Exemplo");
    expect(total()).toHaveTextContent("R$ 89,90");
  });
});

// `waitFor` looks again on an interval, and the intervals only pass when a test says so.
async function eventually(check: () => void) {
  for (let attempt = 0; attempt < 100; attempt++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));
    try {
      return check();
    } catch {}
  }
  check();
}

const waitForWatch = () => eventually(() => expect(vi.getTimerCount()).toBeGreaterThan(0));
const waitForText = (text: string) =>
  eventually(() => expect(main().getByText(text)).toBeInTheDocument());
