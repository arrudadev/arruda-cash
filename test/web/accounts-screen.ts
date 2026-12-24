import { screen, waitFor } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { expect } from "vitest";
import type { AccountsOverview } from "@/features/accounts/lib/accounts";
import type { accountsApi } from "./accounts-api";
import { renderApp } from "./render-app";

export async function openAccounts(api: ReturnType<typeof accountsApi>, data?: AccountsOverview) {
  if (data) {
    api.overview = data;
  }
  const user = renderApp("/accounts");
  await screen.findByRole("heading", { level: 1 });
  await waitFor(() =>
    expect(screen.queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument(),
  );
  return user;
}

export const toggle = (name: string) =>
  screen.getByRole("switch", { name: new RegExp(`^Sincronizar ${name},`) });

/** The ways to leave a panel on desktop besides its buttons. */
export const waysToDismiss = [
  ["the X", (user: UserEvent) => user.click(screen.getByRole("button", { name: "Fechar" }))],
  ["Escape", (user: UserEvent) => user.keyboard("{Escape}")],
] as const;
