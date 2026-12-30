import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const standaloneDir = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.resolve(standaloneDir, "..");

export default defineConfig({
  root: standaloneDir,
  resolve: {
    alias: { "@": path.resolve(workspace, "src") },
  },
  plugins: [tailwindcss(), react()],
  build: {
    outDir: path.resolve(standaloneDir, "dist"),
    emptyOutDir: true,
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: 100_000_000,
    rollupOptions: {
      output: {
        format: "iife",
        name: "PrimalDemo",
        inlineDynamicImports: true,
        entryFileNames: "primal.js",
        assetFileNames: "primal[extname]",
      },
    },
  },
});
