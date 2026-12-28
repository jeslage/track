import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Two builds: the default one for the desktop app (relative asset paths, `dist`) and `--mode web` for the server
// (absolute paths, `dist-web`, which `packages/server` serves).
export default defineConfig(({ mode }) => ({
  base: mode === "web" ? "/" : "./",
  build: { outDir: mode === "web" ? "dist-web" : "dist" },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [{ find: "@", replacement: here("./src") }],
  },
  server: { fs: { allow: [here("../..")] } },
}));
