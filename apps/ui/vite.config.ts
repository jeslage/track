import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Until the Next dashboard is retired, the shadcn components and the messages stay in apps/dashboard and are used from
// there (no copy). Retiring it means `git mv` of components/ui and messages/ here, and dropping these two aliases.
export default defineConfig({
  // Relative asset paths: the desktop app loads the build from a file or a custom protocol, not from "/".
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: /^@\/components\/ui\//, replacement: `${here("../dashboard/components/ui")}/` },
      { find: "@dashboard-messages", replacement: here("../dashboard/messages") },
      { find: "@", replacement: here("./src") },
    ],
  },
  server: { fs: { allow: [here("../..")] } },
});
