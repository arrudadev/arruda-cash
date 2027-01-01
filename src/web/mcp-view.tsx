import "./features/mcp-view/lib/without-eval";
import latinFont from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?inline";
import { createRoot } from "react-dom/client";
import { ViewApp } from "./features/mcp-view/components/view-app";
import "./mcp-view.css";

// From its bytes, which the policy of the conversation does not stop, as it would a font from an address.
const bytes = Uint8Array.from(atob(latinFont.slice(latinFont.indexOf(",") + 1)), (character) =>
  character.charCodeAt(0),
);
document.fonts.add(new FontFace("Geist Variable", bytes, { weight: "100 900" }));

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root element");
}
createRoot(root).render(<ViewApp />);
