import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { routes } from "@/routes";

vi.mock("@/features/auth/pages/login-page", () => ({
  LoginPage: () => {
    throw new Error("secret detail");
  },
}));

afterEach(() => {
  vi.restoreAllMocks();
});

it("replaces a broken page without showing the error", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});

  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ["/login"] })} />);

  expect(await screen.findByRole("heading", { name: "Algo deu errado" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Recarregar" })).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent("secret detail");
});
