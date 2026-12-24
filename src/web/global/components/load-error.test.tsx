import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LoadError } from "./load-error";

describe("LoadError", () => {
  it("offers to try again, once at a time", async () => {
    const onRetry = vi.fn();
    const { rerender } = render(<LoadError onRetry={onRetry} retrying={false} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "Tentar de novo" }));
    rerender(<LoadError onRetry={onRetry} retrying />);

    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeDisabled();
  });
});
