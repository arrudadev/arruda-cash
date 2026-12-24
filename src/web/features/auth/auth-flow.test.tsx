import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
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

let signedIn: boolean;
let signInResponse: () => Response;
let signOutResponse: () => Response;

beforeEach(() => {
  signedIn = false;
  signInResponse = () => {
    signedIn = true;
    return Response.json({ user: session.user });
  };
  signOutResponse = () => {
    signedIn = false;
    return Response.json({ success: true });
  };

  fetchMock.mockImplementation(async (input) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    switch (pathname) {
      case "/api/auth/get-session":
        return Response.json(signedIn ? session : null);
      case "/api/auth/sign-in/email":
        return signInResponse();
      case "/api/auth/sign-out":
        return signOutResponse();
      default:
        throw new Error(`Unexpected request: ${pathname}`);
    }
  });
});

function renderApp(queryClient = createQueryClient()) {
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: ["/"] })} />
    </QueryClientProvider>,
  );
}

async function submitCredentials() {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("E-mail"), "ana@example.com");
  await user.type(screen.getByLabelText("Senha"), "correct-horse-battery");
  await user.click(screen.getByRole("button", { name: "Entrar" }));
  return user;
}

async function chooseSignOut(user: UserEvent) {
  await user.click(await screen.findByRole("button", { name: "Minha conta" }));
  await user.click(await screen.findByRole("menuitem", { name: "Sair" }));
  return screen.findByRole("dialog", { name: "Sair do Arruda Cash?" });
}

async function openSignOut() {
  const user = await submitCredentials();
  return { user, dialog: await chooseSignOut(user) };
}

function stubMobileViewport() {
  const matchMedia = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...matchMedia(query),
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe("auth flow", () => {
  it("sends visitors to the login page and signs them in", async () => {
    renderApp();

    await submitCredentials();

    expect(await screen.findByRole("heading", { name: "Visão geral" })).toBeInTheDocument();
  });

  it("signs out after confirmation in the account menu", async () => {
    renderApp();

    const { user, dialog } = await openSignOut();
    expect(signedIn).toBe(true);
    await user.click(within(dialog).getByRole("button", { name: "Sair" }));

    expect(await screen.findByRole("button", { name: "Entrar" })).toBeInTheDocument();
    expect(signedIn).toBe(false);
  });

  it("signs out after confirmation in the drawer on mobile", async () => {
    stubMobileViewport();
    renderApp();
    const user = await submitCredentials();

    await user.click(await screen.findByRole("link", { name: "Mais" }));
    await user.click(screen.getByRole("button", { name: /^Sair/ }));
    const drawer = await screen.findByRole("dialog", { name: "Sair do Arruda Cash?" });
    await user.click(within(drawer).getByRole("button", { name: "Sair" }));

    expect(await screen.findByRole("button", { name: "Entrar" })).toBeInTheDocument();
  });

  it("stays signed in when the sign-out is canceled", async () => {
    renderApp();

    const { user, dialog } = await openSignOut();
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining("/sign-out"),
      expect.anything(),
    );
    expect(signedIn).toBe(true);
  });

  it("keeps the confirmation open when the sign-out fails", async () => {
    signOutResponse = () => Response.json({}, { status: 500 });
    renderApp();

    const { user, dialog } = await openSignOut();
    await user.click(within(dialog).getByRole("button", { name: "Sair" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Não foi possível concluir a operação.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await chooseSignOut(user);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("forgets the data of the previous user when someone signs in", async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(["items"], ["private"]);
    renderApp(queryClient);

    await submitCredentials();
    await screen.findByRole("heading", { name: "Visão geral" });

    expect(queryClient.getQueryData(["items"])).toBeUndefined();
  });

  it("explains wrong credentials", async () => {
    signInResponse = () => Response.json({ code: "INVALID_EMAIL_OR_PASSWORD" }, { status: 401 });
    renderApp();

    await submitCredentials();

    expect(await screen.findByRole("alert")).toHaveTextContent("E-mail ou senha incorretos.");
  });

  it("explains rate limiting", async () => {
    signInResponse = () => Response.json({ message: "Too many requests" }, { status: 429 });
    renderApp();

    await submitCredentials();

    expect(await screen.findByRole("alert")).toHaveTextContent("Muitas tentativas.");
  });
});
