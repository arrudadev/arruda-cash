import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { stubMobileViewport } from "../../../../test/web/viewport";
import { SidePanel } from "./side-panel";

function renderPanel() {
  const onSubmit = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <SidePanel
      open
      onOpenChange={onOpenChange}
      title="Título"
      description="Descrição"
      onSubmit={onSubmit}
      footer={<button type="submit">Salvar</button>}
    >
      <input aria-label="Nome" name="name" />
    </SidePanel>,
  );
  return { user: userEvent.setup(), onSubmit, onOpenChange };
}

describe("SidePanel", () => {
  it("is a dialog that submits its form and closes", async () => {
    const { user, onSubmit, onOpenChange } = renderPanel();

    expect(await screen.findByRole("dialog", { name: "Título" })).toHaveAccessibleDescription(
      "Descrição",
    );
    await user.type(screen.getByRole("textbox", { name: "Nome" }), "a{Enter}");
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit.mock.calls[0]?.[0].get("name")).toBe("a");

    await user.click(screen.getByRole("button", { name: "Fechar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything());
  });

  it("has no close button on mobile, where the drawer is swiped away", async () => {
    stubMobileViewport();
    renderPanel();

    expect(await screen.findByRole("dialog", { name: "Título" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Fechar" })).not.toBeInTheDocument();
  });
});
