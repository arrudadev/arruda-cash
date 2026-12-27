import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { createQueryClient } from "@/global/lib/query-client";
import { routes } from "@/routes";

export function renderApp(path: string, queryClient = createQueryClient()) {
  return renderRouter(createMemoryRouter(routes, { initialEntries: [path] }), queryClient);
}

/** For a test that also looks at the address. */
export function renderRouter(
  router: ReturnType<typeof createMemoryRouter>,
  queryClient = createQueryClient(),
) {
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
