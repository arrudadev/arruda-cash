import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/global/lib/query-client";
import { routes } from "@/routes";

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

const session = { user: { id: "1", name: "Ana", email: "ana@example.com" }, session: { id: "1" } };

const answers: Record<string, unknown> = {
  "/api/accounts": { canSync: true, firstChoice: false, banks: [] },
  "/api/categories": [],
  "/api/commitments": { hasAny: false, items: [], installments: [] },
  "/api/overview": { hasAny: false },
  "/api/rules": [],
  "/api/sync": { state: "idle", lastCompletedAt: null, added: 0, failedAccountIds: [] },
  "/api/transactions/search": {
    items: [],
    total: 0,
    counts: { all: 0, review: 0 },
    hasAny: false,
  },
};

beforeEach(() => {
  fetchMock.mockImplementation(async (input) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input, location.origin);
    return Response.json(answers[pathname] ?? session);
  });
});

async function renderAt(path: string) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { level: 1 });
  return userEvent.setup();
}

const sidebar = () => within(screen.getByRole("navigation", { name: "Menu lateral" }));
const bottomBar = () => within(screen.getByRole("navigation", { name: "Menu inferior" }));

function activeLinks(navigation: ReturnType<typeof sidebar>) {
  return navigation
    .getAllByRole("link")
    .filter((link) => link.hasAttribute("aria-current"))
    .map((link) => link.textContent);
}

describe("navigation", () => {
  it.each([
    ["/", "Visão geral", "Suas despesas aparecem aqui", "Início"],
    ["/transactions", "Lançamentos", "Nenhum lançamento ainda", "Lançamentos"],
    ["/commitments", "Compromissos", "Nenhum compromisso ainda", "Compromissos"],
    ["/categories", "Categorias e regras", "Nenhuma categoria ainda", "Mais"],
    ["/accounts", "Bancos e cartões", "Nenhuma conta encontrada", "Mais"],
  ])("shows %s and marks it as the current page", async (path, title, emptyTitle, tab) => {
    await renderAt(path);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    expect(await screen.findByRole("heading", { level: 2 })).toHaveTextContent(emptyTitle);
    expect(activeLinks(sidebar())).toEqual([title]);
    expect(activeLinks(bottomBar())).toEqual([tab]);
  });

  it("names the app above the pages, where there is no sidebar", async () => {
    await renderAt("/");

    const main = screen.getByRole("main");
    const appHeader = screen.getAllByRole("banner").find((banner) => !main.contains(banner));
    expect(appHeader).toHaveTextContent("Arruda Cash");
  });

  it("moves between pages with the sidebar and the bottom bar", async () => {
    const user = await renderAt("/");

    await user.click(sidebar().getByRole("link", { name: "Compromissos" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Compromissos");

    await user.click(bottomBar().getByRole("link", { name: "Lançamentos" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Lançamentos");
  });

  it("reaches the other pages through Mais and comes back", async () => {
    const user = await renderAt("/more");

    expect(activeLinks(bottomBar())).toEqual(["Mais"]);
    expect(screen.getByRole("button", { name: /^Sair/ })).toHaveTextContent("ana@example.com");

    await user.click(
      within(screen.getByRole("main")).getByRole("link", { name: "Bancos e cartões" }),
    );
    expect(bottomBar().getByRole("link", { name: "Mais" })).toHaveAttribute("aria-current", "true");

    await user.click(screen.getByRole("link", { name: "Voltar" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Mais");
  });

  it.each(["/", "/transactions"])("takes from %s to the accounts", async (path) => {
    const user = await renderAt(path);

    await user.click(await screen.findByRole("link", { name: "Escolher contas" }));

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Bancos e cartões");
  });

  it("shows who is signed in in the account menu", async () => {
    const user = await renderAt("/");

    await user.click(screen.getByRole("button", { name: "Minha conta" }));

    expect(await screen.findByRole("menu")).toHaveTextContent("ana@example.com");
    expect(screen.getByRole("menuitem", { name: "Sair" })).toBeInTheDocument();
  });
});
