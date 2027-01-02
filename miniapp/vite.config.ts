import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

/** Outside Telegram its script has nothing to talk to, and a single file must not load any. */
const withoutTelegram: Plugin = {
  name: "without-telegram",
  transformIndexHtml: (html) => html.replace(/\s*<script src="https:\/\/telegram\.org[^>]*><\/script>/, ""),
};

/**
 * Cloudflare's rules for the files: names in assets/ change with their content, the page doesn't.
 * And none of it is for a search engine: on non-bank.app the app stands next to the site, whose pages are.
 */
const headers: Plugin = {
  name: "headers",
  apply: "build",
  closeBundle() {
    mkdirSync("dist", { recursive: true });
    writeFileSync("dist/_headers", "/app/\n  Cache-Control: no-cache\n\n/app/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n\n/app/*\n  X-Robots-Tag: noindex\n");
  },
};

/**
 * The most that the script the app starts from may weigh, in bytes as they
 * travel (gzip). It was 207 000 until debts were simplified in groups: the
 * first screen says who owes whom, and that is worked out with the plans of
 * the groups now, which is some 1 300 bytes that cannot come later.
 */
const START_BUDGET = 208_000;

/**
 * The page fetches one script before it shows anything, and this keeps it so.
 * The builder moves what several files share into files of their own when a
 * file waits for something at its top level, and the app then starts from five
 * requests; and what is added to the app lands in the first script unless it
 * is told to come later (src/lib/later.ts). Neither is seen in the app itself.
 */
const startBudget: Plugin = {
  name: "start-budget",
  apply: "build",
  generateBundle(_, bundle) {
    for (const chunk of Object.values(bundle)) {
      if (chunk.type !== "chunk" || !chunk.isEntry) continue;
      const bytes = gzipSync(chunk.code, { level: 9 }).length;
      if (chunk.imports.length > 0) {
        this.error(`The app has to start from one script, and ${chunk.fileName} waits for ${chunk.imports.join(", ")}. Is something awaited at the top of a file? See src/main.tsx.`);
      }
      if (bytes > START_BUDGET) {
        this.error(`The script the app starts from is ${bytes} bytes gzipped, and may be ${START_BUDGET}. What the first screen can do without goes to a file of its own: src/lib/later.ts.`);
      }
      console.log(`start: ${chunk.fileName} is ${bytes} bytes gzipped, of ${START_BUDGET}`);
    }
  },
};

// `vite`              the app on demo data, for work on the screens
// `vite build`        what goes to non-bank.app/app
// `vite build --mode demo`   the same demo as one HTML file
export default defineConfig(({ mode }) => ({
  base: mode === "production" ? "/app/" : "./",
  define: { __DEMO__: JSON.stringify(mode !== "production") },
  plugins: [react(), ...(mode === "demo" ? [withoutTelegram, viteSingleFile()] : [headers, ...(mode === "production" ? [startBudget] : [])])],
  resolve: {
    // Motion loads its layout and drag code later; one file has no later.
    alias: mode === "demo" ? { "motion/react": "motion/react-sync" } : {},
  },
  // Files with addresses of their own (public/), which the demo has no use for: it is one file.
  publicDir: mode === "demo" ? false : "public",
  build: {
    target: "es2022",
    // dist/ is what Cloudflare serves from the root of the site.
    outDir: mode === "demo" ? "dist-demo" : "dist/app",
    sourcemap: mode === "production",
  },
}));
