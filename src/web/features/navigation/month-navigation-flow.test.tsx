import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "@/routes";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderRouter } from "../../../../test/web/render-app";
import { transaction } from "../../../../test/web/transactions-fixtures";
import { stubMobileViewport } from "../../../../test/web/viewport";

let api: ReturnType<typeof fakeApi>;
let router: ReturnType<typeof createMemoryRouter>;

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 0, 20, 12));
  api = fakeApi();
  api.transactions = [transaction()];
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
});

const screens = [
  ["Visão geral", "/"],
  ["Lançamentos", "/transactions"],
  ["Compromissos", "/commitments"],
] as const;

async function open(path: string) {
  router = createMemoryRouter(routes, { initialEntries: [path] });
  const user = renderRouter(router);
  await screen.findByRole("button", { name: /^Mês: / });
  return user;
}

const address = () => router.state.location.pathname + router.state.location.search;
const previous = () => screen.getByRole("button", { name: "Mês anterior" });
const next = () => screen.getByRole("button", { name: "Próximo mês" });
const picker = () => screen.getByRole("button", { name: /^Mês: / });
const shows = (month: string) => expect(picker()).toHaveAccessibleName(`Mês: ${month}`);
const disabled = (button: HTMLElement) => button.getAttribute("aria-disabled") === "true";

describe.each(screens)("arrows of the month in %s", (_, path) => {
  it.each(["desktop", "mobile"])("go one month at a time, across years, on %s", async (device) => {
    if (device === "mobile") {
      stubMobileViewport();
    }
    const user = await open(path);

    await user.click(previous());

    shows("dezembro de 2025");
    expect(address()).toBe(`${path}?month=2025-12`);

    await user.click(next());

    shows("janeiro de 2026");
    expect(address()).toBe(path);

    await user.click(next());

    shows("fevereiro de 2026");
    expect(address()).toBe(`${path}?month=2026-02`);
  });

  it("stop the previous one at the first month, without losing the focus", async () => {
    api.importStart = "2025-12";
    const user = await open(path);
    await waitFor(() => expect(api.requests.map((r) => r.path)).toContain("/api/import-start"));

    await user.click(previous());

    await waitFor(() => expect(disabled(previous())).toBe(true));
    expect(previous()).toHaveFocus();

    await user.click(previous());

    shows("dezembro de 2025");
    expect(disabled(next())).toBe(false);
  });
});

describe("first month", () => {
  it("also stops the arrow in a month before it, which the picker still reaches", async () => {
    api.importStart = "2026-01";
    const user = await open("/transactions");
    await waitFor(() => expect(disabled(previous())).toBe(true));

    await user.click(picker());
    const months = within(await screen.findByRole("dialog", { name: "Escolher mês" }));
    await user.click(months.getByRole("button", { name: "Ano anterior" }));
    await user.click(months.getByRole("button", { name: "novembro de 2025" }));

    shows("novembro de 2025");
    expect(disabled(previous())).toBe(true);
    await user.click(next());
    shows("dezembro de 2025");
  });

  it.each([
    ["was not chosen", () => {}],
    ["does not load", () => api.fail("GET /api/import-start", 400)],
    [
      "is still loading",
      () => api.respond("GET /api/import-start", () => new Promise<Response>(() => {})),
    ],
  ])("does not limit the arrow when it %s", async (_, arrange) => {
    arrange();
    const user = await open("/transactions?month=2025-01");

    await user.click(previous());

    shows("dezembro de 2024");
    expect(disabled(previous())).toBe(false);
  });
});

const sidebar = () => within(screen.getByRole("navigation", { name: "Menu lateral" }));
const bottomBar = () => within(screen.getByRole("navigation", { name: "Menu inferior" }));
const title = () => screen.getByRole("heading", { level: 1 });
const hrefs = (navigation: ReturnType<typeof sidebar>) =>
  navigation.getAllByRole("link").map((link) => link.getAttribute("href"));

describe("month kept through the menu", () => {
  it("follows the person in the sidebar, also through the screens without a month", async () => {
    const user = await open("/transactions?month=2025-11");

    expect(hrefs(sidebar())).toEqual([
      "/?month=2025-11",
      "/transactions?month=2025-11",
      "/commitments?month=2025-11",
      "/categories",
      "/accounts",
    ]);

    await user.click(sidebar().getByRole("link", { name: "Categorias e regras" }));
    await user.click(sidebar().getByRole("link", { name: "Bancos e cartões" }));
    await user.click(sidebar().getByRole("link", { name: "Compromissos" }));

    expect(address()).toBe("/commitments?month=2025-11");
    shows("novembro de 2025");
  });

  it("follows the person in the bottom bar, also through Mais", async () => {
    stubMobileViewport();
    const user = await open("/?month=2025-11");

    await user.click(bottomBar().getByRole("link", { name: "Mais" }));
    await user.click(
      within(screen.getByRole("main")).getByRole("link", { name: "Categorias e regras" }),
    );
    await user.click(bottomBar().getByRole("link", { name: "Lançamentos" }));

    expect(address()).toBe("/transactions?month=2025-11");
    shows("novembro de 2025");
    expect(bottomBar().getByRole("link", { name: "Início" })).toHaveAttribute(
      "href",
      "/?month=2025-11",
    );
  });

  it("is the one chosen last, also with an arrow", async () => {
    const user = await open("/commitments");

    await user.click(previous());
    await user.click(sidebar().getByRole("link", { name: "Lançamentos" }));

    expect(address()).toBe("/transactions?month=2025-12");
  });

  it("is the current one once it is chosen again", async () => {
    const user = await open("/transactions?month=2025-12");

    await user.click(next());
    await user.click(sidebar().getByRole("link", { name: "Categorias e regras" }));
    await user.click(sidebar().getByRole("link", { name: "Lançamentos" }));

    expect(address()).toBe("/transactions");
    shows("janeiro de 2026");
  });

  it("follows the back button", async () => {
    const user = await open("/transactions?month=2025-11");
    await user.click(previous());

    await act(() => router.navigate(-1));

    expect(address()).toBe("/transactions?month=2025-11");
    await user.click(sidebar().getByRole("link", { name: "Categorias e regras" }));
    await act(() => router.navigate(-1));
    expect(address()).toBe("/transactions?month=2025-11");
    expect(hrefs(sidebar())).toContain("/?month=2025-11");
  });

  it("is kept without the rest of the address", async () => {
    const user = await open(
      "/transactions?month=2025-11&view=ignored&account=account-2&category=none&type=everyday&page=2",
    );

    await user.click(sidebar().getByRole("link", { name: "Visão geral" }));
    await user.click(sidebar().getByRole("link", { name: "Lançamentos" }));

    expect(address()).toBe("/transactions?month=2025-11");
  });

  it.each(["2026-01", "2026-13"])("is not in the menu when the address says %s", async (month) => {
    await open(`/transactions?month=${month}`);

    expect(hrefs(sidebar()).slice(0, 3)).toEqual(["/", "/transactions", "/commitments"]);
  });

  it("is the current one when the app is opened again at an address without a month", async () => {
    const user = await open("/transactions?month=2025-11");
    cleanup();

    await open("/transactions");

    shows("janeiro de 2026");
    await user.click(sidebar().getByRole("link", { name: "Categorias e regras" }));
    expect(title()).toHaveTextContent("Categorias e regras");
    expect(hrefs(sidebar()).slice(0, 3)).toEqual(["/", "/transactions", "/commitments"]);
  });
});

describe("month of a form", () => {
  it("has no arrows", async () => {
    const user = await open("/commitments");

    await user.click(screen.getByRole("button", { name: "Novo compromisso" }));

    const panel = within(await screen.findByRole("dialog", { name: "Novo compromisso" }));
    expect(panel.getByRole("button", { name: /^Começa em: / })).toBeInTheDocument();
    expect(panel.queryByRole("button", { name: "Mês anterior" })).not.toBeInTheDocument();
    expect(panel.queryByRole("button", { name: "Próximo mês" })).not.toBeInTheDocument();
  });
});
