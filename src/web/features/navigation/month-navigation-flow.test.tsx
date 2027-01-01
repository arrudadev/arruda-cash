import { screen, waitFor, within } from "@testing-library/react";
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
