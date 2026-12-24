import { render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it } from "vitest";
import { Toaster } from "./toaster";

describe("Toaster", () => {
  it("shows the messages sent to it", async () => {
    render(<Toaster />);

    toast.error("Não foi possível salvar.");

    expect(await screen.findByText("Não foi possível salvar.")).toBeInTheDocument();
  });
});
