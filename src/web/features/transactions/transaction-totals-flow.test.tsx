import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "@/routes";
import { category } from "../../../../test/web/categories-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderRouter } from "../../../../test/web/render-app";
import { syncStatus } from "../../../../test/web/sync-fixtures";
import { transaction } from "../../../../test/web/transactions-fixtures";
import { stubMobileViewport } from "../../../../test/web/viewport";

let api: ReturnType<typeof fakeApi>;

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

const transactions = [
  transaction({ id: "market", amountCents: -34117 }),
  transaction({ id: "refund", description: "Estorno Mercado", amountCents: 4117 }),
  transaction({ id: "station", description: "Posto Exemplo", amountCents: -21000 }),
  transaction({
    id: "bill",
    description: "Pagamento do cartão",
    amountCents: -189240,
    ignoredReason: "card_bill",
  }),
  transaction({ id: "gone", description: "Loja Sumida", amountCents: -700, needsReview: true }),
];

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 0, 20, 12));
  api = fakeApi();
  api.transactions = transactions;
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
});

async function open(address = "") {
  const router = createMemoryRouter(routes, { initialEntries: [`/transactions${address}`] });
  const user = renderRouter(router);
  await screen.findByRole("heading", { level: 1 });
  await loaded();
  return user;
}

const loaded = () =>
  waitFor(() => {
    expect(screen.queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument();
    expect(document.querySelector("[aria-busy=true]")).not.toBeInTheDocument();
  });
const main = () => within(screen.getByRole("main"));
const monthTotal = () => main().getByRole("region", { name: /^Gastos em / });
const spaced = (text: string | null) => text?.replace(/\s/g, " ");
const shown = () => spaced(monthTotal().textContent);

const january =
  "Gastos em janeiroR$ 510,002 gastos, menos R$ 41,17 de 1 estorno. Ficam fora 1 ignorado e 1 que não aparece mais no banco.";

describe("total of the month", () => {
  it.each([
    ["desktop", () => {}],
    ["mobile", stubMobileViewport],
  ])("shows what was spent and what was left out, on %s", async (_, viewport) => {
    viewport();
    await open();

    expect(shown()).toBe(january);
  });

  it("stays the same in the tab of the ignored and with a search", async () => {
    const user = await open("?view=ignored");

    expect(shown()).toBe(january);

    await user.click(main().getByRole("tab", { name: /^Gastos/ }));
    await user.type(main().getByRole("searchbox"), "posto");
    await waitFor(() => expect(main().queryByText("Mercado Exemplo")).not.toBeInTheDocument());

    expect(shown()).toBe(january);
  });

  it("is not shown in the tab of what is to review, which is not only of the month", async () => {
    await open("?view=review");

    expect(main().getByText("Loja Sumida")).toBeInTheDocument();
    expect(main().queryByRole("region", { name: /^Gastos em / })).not.toBeInTheDocument();
  });

  it("is zero in a month without transactions", async () => {
    await open("?month=2025-12");

    expect(shown()).toBe("Gastos em dezembroR$ 0,00Nenhum lançamento conta ainda.");
  });

  it("has its title, and no amount yet, while loading", async () => {
    api.respond("POST /api/transactions/search", () => new Promise<Response>(() => {}));
    const router = createMemoryRouter(routes, { initialEntries: ["/transactions"] });
    renderRouter(router);
    await screen.findByRole("heading", { level: 1 });

    expect(monthTotal()).toHaveTextContent(/^Gastos em janeiro$/);
  });

  it.each(["POST /api/transactions/search", "GET /api/accounts", "GET /api/categories"])(
    "is not shown when the page does not load because %s failed",
    async (route) => {
      api.fail(route, 400);
      const router = createMemoryRouter(routes, { initialEntries: ["/transactions"] });
      renderRouter(router);

      expect(await screen.findByText("Não foi possível carregar")).toBeInTheDocument();
      expect(main().queryByRole("region", { name: /^Gastos em / })).not.toBeInTheDocument();
    },
  );

  it("does not show the amount of the previous month while the chosen one loads", async () => {
    const user = await open();
    api.respond("POST /api/transactions/search", () => new Promise<Response>(() => {}));

    await user.click(main().getByRole("button", { name: /^Mês: / }));
    await user.click(await screen.findByRole("button", { name: "Ano anterior" }));
    await user.click(screen.getByRole("button", { name: "dezembro de 2025" }));

    await waitFor(() => expect(shown()).toBe("Gastos em dezembro"));
  });

  it("changes when a transaction stops counting", async () => {
    const user = await open();

    await user.click(main().getByRole("button", { name: "Posto Exemplo" }));
    await user.click(await screen.findByRole("switch", { name: "Contar nos totais" }));
    await user.click(screen.getByRole("combobox", { name: "Motivo" }));
    await user.click(await screen.findByRole("option", { name: "Outro" }));
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(shown()).toContain("R$ 300,00"));
    expect(shown()).toContain("Ficam fora 2 ignorados e 1 que não aparece mais no banco.");
  });

  it.each([
    ["Manter", "R$ 517,00"],
    ["Remover", "R$ 510,00"],
  ])("changes with what was in review, after the answer %s", async (answer, amount) => {
    const user = await open();

    await user.click(main().getByRole("button", { name: "Loja Sumida" }));
    await user.click(await screen.findByRole("button", { name: answer }));
    if (answer === "Remover") {
      const dialog = await screen.findByRole("dialog", { name: "Remover este lançamento?" });
      await user.click(within(dialog).getByRole("button", { name: "Remover" }));
    }

    await waitFor(() => expect(shown()).toContain("Fica fora 1 ignorado."));
    expect(shown()).toContain(amount);
  });

  it("changes when a synchronization ends", async () => {
    api.sync = syncStatus({ state: "running" });
    await open();

    api.transactions = [...transactions, transaction({ id: "new", amountCents: -1000 })];
    api.sync = syncStatus({ state: "finished", added: 1 });

    await waitFor(() => expect(shown()).toContain("R$ 520,00"), { timeout: 5000 });
  });
});

describe("total of what is found", () => {
  const found = () => spaced(main().queryByText(/ achou /)?.textContent ?? null) ?? "";
  const type = (user: UserEvent, text: string) => user.type(main().getByRole("searchbox"), text);
  async function choose(user: UserEvent, field: string, option: string) {
    await user.click(screen.getByRole("combobox", { name: field }));
    await user.click(await screen.findByRole("option", { name: option }));
  }

  it.each(["", "?view=ignored", "?view=review"])(
    "is not said without a search or a filter (%s)",
    async (address) => {
      await open(address);

      expect(main().queryByText(/ achou /)).not.toBeInTheDocument();
    },
  );

  it("is of the search, and leaves the total of the month as it is", async () => {
    const user = await open();

    await type(user, "posto");

    await waitFor(() => expect(found()).toBe("A busca achou 1 lançamento, somando R$ 210,00."));
    expect(shown()).toBe(january);
  });

  it("is of every page, not only of the one shown", async () => {
    api.transactions = Array.from({ length: 30 }, (_, index) =>
      transaction({ id: `${index}`, amountCents: -100 }),
    );
    const user = await open();

    await type(user, "mercado");

    await waitFor(() => expect(found()).toBe("A busca achou 30 lançamentos, somando R$ 30,00."));
  });

  it("is of the filters, and shows with a plus when more came back than was spent", async () => {
    api.transactions = [
      transaction({ categoryId: "category-1", amountCents: 500 }),
      transaction({ id: "other" }),
    ];
    api.categories = [category()];
    const user = await open();

    await choose(user, "Categoria", "Mercado");

    await waitFor(() => expect(found()).toBe("O filtro achou 1 lançamento, somando +R$ 5,00."));
  });

  it.each([
    [1, "1 não aparece mais no banco e fica fora da soma."],
    [2, "2 não aparecem mais no banco e ficam fora da soma."],
  ])("says what is listed and left out of the sum (%i)", async (gone, left) => {
    api.transactions = [
      transaction({ amountCents: -1000 }),
      ...Array.from({ length: gone }, (_, index) =>
        transaction({ id: `gone-${index}`, needsReview: true }),
      ),
    ];
    const user = await open();

    await type(user, "mercado");

    await waitFor(() =>
      expect(found()).toBe(`A busca achou ${gone + 1} lançamentos, somando R$ 10,00. ${left}`),
    );
  });

  it.each([
    [1, "A busca achou 1 lançamento, que não conta nos totais."],
    [2, "A busca achou 2 lançamentos, que não contam nos totais."],
  ])("has no sum in the tab of the ignored (%i)", async (count, text) => {
    api.transactions = Array.from({ length: count }, (_, index) =>
      transaction({ id: `${index}`, ignoredReason: "other" }),
    );
    const user = await open("?view=ignored");

    await type(user, "mercado");

    await waitFor(() => expect(found()).toBe(text));
  });

  it("is not said for a filter that the ignored ones do not have", async () => {
    await open("?view=ignored&category=none&type=installments");

    expect(main().queryByText(/ achou /)).not.toBeInTheDocument();
  });

  it("is said for the account of the ignored ones", async () => {
    await open("?view=ignored&account=account-2");

    expect(found()).toBe("O filtro achou 1 lançamento, que não conta nos totais.");
  });
});
