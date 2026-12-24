import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/global/lib/query-client";
import { routes } from "@/routes";
import { useSignOut } from "./hooks/use-sign-out";

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

const offlineMessage = "Sem conexão com o servidor. Verifique sua internet e tente novamente.";

beforeEach(() => {
  fetchMock.mockImplementation(async (input) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    if (pathname === "/api/auth/get-session") {
      return Response.json(null);
    }
    throw new TypeError("Failed to fetch");
  });
});

function Providers({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={createQueryClient()}>{children}</QueryClientProvider>;
}

describe("auth without a connection", () => {
  it("explains that the sign-in could not reach the server", async () => {
    const user = userEvent.setup();
    render(
      <Providers>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: ["/login"] })} />
      </Providers>,
    );

    await user.type(await screen.findByLabelText("E-mail"), "ana@example.com");
    await user.type(screen.getByLabelText("Senha"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(offlineMessage);
  });

  it("explains that the sign-out could not reach the server", async () => {
    const { result } = renderHook(useSignOut, { wrapper: Providers });

    act(() => result.current.mutate());

    await waitFor(() => expect(result.current.error?.message).toBe(offlineMessage));
  });
});
