import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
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

let signedIn: boolean;
let signInResponse: () => Response;

beforeEach(() => {
  signedIn = false;
  signInResponse = () => {
    signedIn = true;
    return Response.json({ user: session.user });
  };

  fetchMock.mockImplementation(async (input) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    switch (pathname) {
      case "/api/auth/get-session":
        return Response.json(signedIn ? session : null);
      case "/api/auth/sign-in/email":
        return signInResponse();
      case "/api/auth/sign-out":
        signedIn = false;
        return Response.json({ success: true });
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

describe("auth flow", () => {
  it("sends visitors to the login page, signs them in and out", async () => {
    renderApp();

    const user = await submitCredentials();
    expect(await screen.findByRole("heading", { name: "Olá, Ana" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sair" }));
    expect(await screen.findByRole("button", { name: "Entrar" })).toBeInTheDocument();
  });

  it("forgets the data of the previous user when someone signs in", async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(["items"], ["private"]);
    renderApp(queryClient);

    await submitCredentials();
    await screen.findByRole("heading", { name: "Olá, Ana" });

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
