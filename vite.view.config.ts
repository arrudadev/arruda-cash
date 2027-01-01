import { rename } from "node:fs/promises";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const fromRoot = (path: string) => resolve(import.meta.dirname, path);

/**
 * The view that the MCP server shows in a conversation: one file with everything inside, because it is
 * read as text and may ask for nothing. It goes to `public/`, from where the app serves it.
 */
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    viteSingleFile(),
    {
      name: "as-text",
      // Not a page of the app, which the assets would answer at another address.
      writeBundle: () => rename(fromRoot("public/mcp-view.html"), fromRoot("public/mcp-view.txt")),
    },
  ],
  resolve: { alias: { "@": fromRoot("src/web") } },
  publicDir: false,
  build: {
    outDir: "public",
    emptyOutDir: false,
    rollupOptions: { input: fromRoot("mcp-view.html") },
  },
});
