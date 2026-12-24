import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it } from "vitest";
import { routes } from "@/routes";

it("says that an unknown address does not exist and offers the overview", async () => {
  const router = createMemoryRouter(routes, { initialEntries: ["/nothing-here"] });

  render(<RouterProvider router={router} />);

  expect(await screen.findByRole("heading", { name: "Página não encontrada" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Ir para a Visão geral" })).toHaveAttribute("href", "/");
  expect(router.state.location.pathname).toBe("/nothing-here");
});
