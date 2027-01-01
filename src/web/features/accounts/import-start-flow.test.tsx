import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openAccounts } from "../../../../test/web/accounts-screen";
import { fakeApi } from "../../../../test/web/fake-api";
import { transaction } from "../../../../test/web/transactions-fixtures";
import { stubMobileViewport } from "../../../../test/web/viewport";

let api: ReturnType<typeof fakeApi>;

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

beforeEach(() => {
  toast.dismiss();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 6, 15, 12) });
  api = fakeApi();
  api.transactions = [
    transaction({ id: "april", date: "2026-04-10" }),
    transaction({ id: "may", date: "2026-05-31" }),
    transaction({ id: "june", date: "2026-06-01" }),
  ];
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
});

const row = () => screen.getByRole("button", { name: /^Importar a partir de/ });
const save = () => screen.getByRole("button", { name: "Salvar" });
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
const puts = () => api.requests.filter(({ method }) => method === "PUT").map(({ body }) => body);
const idsLeft = () => api.transactions.map(({ id }) => id);

async function openPanel() {
  const user = await openAccounts(api);
  await waitFor(() => expect(row()).toBeEnabled());
  await user.click(row());
  await screen.findByRole("dialog", { name: "Importar a partir de" });
  return user;
}

async function choose(user: UserEvent, month: string) {
  const field = screen.getByRole("button", { name: /^Mês inicial: / });
  const years = Number(month.slice(-4)) - Number(field.textContent?.slice(-4));
  await user.click(field);
  const button = years < 0 ? "Ano anterior" : "Próximo ano";
  for (let step = 0; step < Math.abs(years); step++) {
    await user.click(await screen.findByRole("button", { name: button }));
  }
  await user.click(await screen.findByRole("button", { name: month }));
}

async function askToDelete(user: UserEvent) {
  await choose(user, "junho de 2026");
  await screen.findByText("2 lançamentos serão apagados.");
  await user.click(save());
  return within(await screen.findByRole("dialog", { name: "Apagar 2 lançamentos?" }));
}

describe.each([
  ["desktop", () => {}],
  ["mobile", stubMobileViewport],
])("the month to import from on %s", (_, resize) => {
  beforeEach(() => {
    resize();
  });

  it("starts without one, proposing to delete nothing", async () => {
    const user = await openAccounts(api);
    await waitFor(() => expect(row()).toHaveTextContent("Tudo o que os bancos enviam"));
    await user.click(row());

    expect(
      await screen.findByRole("button", { name: "Mês inicial: julho de 2025" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Nenhum lançamento será apagado.")).toBeInTheDocument();
  });

  it("deletes what is before it only after it is confirmed", async () => {
    const user = await openPanel();

    const dialog = await askToDelete(user);
    expect(dialog.getByText(/^O que é de antes de junho de 2026 será apagado/)).toBeInTheDocument();
    expect(puts()).toEqual([]);
    await user.click(dialog.getByRole("button", { name: "Apagar" }));

    await closed();
    expect(puts()).toEqual([{ month: "2026-06" }]);
    expect(idsLeft()).toEqual(["june"]);
    expect(row()).toHaveTextContent("junho de 2026");
    expect(await screen.findByText("2 lançamentos apagados")).toBeInTheDocument();
  });
});

describe("the month to import from", () => {
  it("deletes nothing when the confirmation is canceled, and keeps the choice", async () => {
    const user = await openPanel();
    const dialog = await askToDelete(user);

    await user.click(dialog.getByRole("button", { name: "Cancelar" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: /^Apagar/ })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: "Mês inicial: junho de 2026" })).toBeInTheDocument();
    expect(puts()).toEqual([]);
  });

  it("is saved without asking when there is nothing to delete", async () => {
    api.transactions = [];
    const user = await openPanel();
    await choose(user, "janeiro de 2025");
    await screen.findByText("Nenhum lançamento será apagado.");

    await user.click(save());

    await closed();
    expect(puts()).toEqual([{ month: "2025-01" }]);
    expect(await screen.findByText("Mês inicial salvo")).toBeInTheDocument();
  });

  it("starts from the saved one, and forgets what was chosen and canceled", async () => {
    api.importStart = "2026-04";
    const user = await openPanel();
    await choose(user, "junho de 2026");

    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await closed();
    await user.click(row());

    expect(
      await screen.findByRole("button", { name: "Mês inicial: abril de 2026" }),
    ).toBeInTheDocument();
    expect(puts()).toEqual([]);
  });

  it("does not accept a month to come", async () => {
    const user = await openPanel();
    await choose(user, "agosto de 2026");

    expect(await screen.findByText("Escolha um mês que já começou.")).toBeInTheDocument();
    expect(save()).toBeDisabled();
    expect(api.requests.some(({ path }) => path.includes("2026-08"))).toBe(false);
  });

  it("cannot be saved without knowing what it deletes, and counts again when asked", async () => {
    api.fail("GET /api/import-start/preview", 400);
    const user = await openPanel();

    const retry = await screen.findByRole("button", { name: "Tentar de novo" });
    expect(screen.getByText("Não foi possível contar o que seria apagado.")).toBeInTheDocument();
    expect(save()).toBeDisabled();

    api.responses.clear();
    await user.click(retry);

    expect(await screen.findByText("Nenhum lançamento será apagado.")).toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it("says in the confirmation that deleting failed, and lets try again", async () => {
    api.fail("PUT /api/import-start", 500);
    const user = await openPanel();
    const dialog = await askToDelete(user);

    await user.click(dialog.getByRole("button", { name: "Apagar" }));

    expect(await dialog.findByRole("alert")).toHaveTextContent("Não foi possível apagar");
    api.responses.clear();
    await user.click(dialog.getByRole("button", { name: "Apagar" }));
    await closed();
    expect(idsLeft()).toEqual(["june"]);
  });

  it("says in the panel that saving failed when there was nothing to delete", async () => {
    api.fail("PUT /api/import-start", 500);
    const user = await openPanel();
    await screen.findByText("Nenhum lançamento será apagado.");

    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível salvar");
  });

  it("does not open when it did not load", async () => {
    api.fail("GET /api/import-start", 400);
    await openAccounts(api);

    await waitFor(() => expect(row()).toHaveTextContent("Não foi possível carregar"));
    expect(row()).toBeDisabled();
  });
});
