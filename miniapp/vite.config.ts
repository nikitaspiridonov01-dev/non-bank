import { mkdirSync, writeFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

/** Outside Telegram its script has nothing to talk to, and a single file must not load any. */
const withoutTelegram: Plugin = {
  name: "without-telegram",
  transformIndexHtml: (html) => html.replace(/\s*<script src="https:\/\/telegram\.org[^>]*><\/script>/, ""),
};

/** Cloudflare's rules for the files: names in assets/ change with their content, the page doesn't. */
const headers: Plugin = {
  name: "headers",
  apply: "build",
  closeBundle() {
    mkdirSync("dist", { recursive: true });
    writeFileSync("dist/_headers", "/app/\n  Cache-Control: no-cache\n\n/app/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n");
  },
};

// `vite`              the app on demo data, for work on the screens
// `vite build`        what goes to non-bank.app/app
// `vite build --mode demo`   the same demo as one HTML file
export default defineConfig(({ mode }) => ({
  base: mode === "production" ? "/app/" : "./",
  define: { __DEMO__: JSON.stringify(mode !== "production") },
  plugins: [react(), ...(mode === "demo" ? [withoutTelegram, viteSingleFile()] : [headers])],
  resolve: {
    // Motion loads its layout and drag code later; one file has no later.
    alias: mode === "demo" ? { "motion/react": "motion/react-sync" } : {},
  },
  build: {
    target: "es2022",
    // dist/ is what Cloudflare serves from the root of the site.
    outDir: mode === "demo" ? "dist-demo" : "dist/app",
    sourcemap: mode === "production",
  },
}));
