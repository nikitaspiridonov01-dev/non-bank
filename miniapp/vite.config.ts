import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

/** Outside Telegram its script has nothing to talk to, and a single file must not load any. */
const withoutTelegram: Plugin = {
  name: "without-telegram",
  transformIndexHtml: (html) => html.replace(/\s*<script src="https:\/\/telegram\.org[^>]*><\/script>/, ""),
};

// `vite`              the app on demo data, for work on the screens
// `vite build`        what goes to non-bank.app/app
// `vite build --mode demo`   the same demo as one HTML file
export default defineConfig(({ mode }) => ({
  base: mode === "production" ? "/app/" : "./",
  define: { __DEMO__: JSON.stringify(mode !== "production") },
  plugins: [react(), ...(mode === "demo" ? [withoutTelegram, viteSingleFile()] : [])],
  resolve: {
    // Motion loads its layout and drag code later; one file has no later.
    alias: mode === "demo" ? { "motion/react": "motion/react-sync" } : {},
  },
  build: {
    target: "es2022",
    outDir: mode === "demo" ? "dist-demo" : "dist",
    sourcemap: mode === "production",
  },
}));
