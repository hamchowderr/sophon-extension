import { resolve } from "node:path";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Static-input MV3 build: each entry point becomes a file in dist/, then a
// post-build hook drops a manifest.json (with Firefox tweaks when
// TARGET=firefox) and copies icon assets into place.
//
// We deliberately avoid @crxjs/vite-plugin — its MV3 service-worker
// handling has been brittle. Static rollup inputs are easier to reason
// about and to debug when something goes wrong in the Web Store review.

const isFirefox = process.env.TARGET === "firefox";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "sophon-extension-manifest",
      writeBundle(options) {
        const outDir = options.dir ?? "dist";
        const raw = readFileSync("public/manifest.json", "utf8");
        const manifest = JSON.parse(raw);

        if (isFirefox) {
          // Firefox-specific: gecko block + scripts array (not service_worker).
          // Both browsers support MV3 from FF 109+; FF runs the background
          // as a non-persistent event page, Chrome as a service worker.
          manifest.browser_specific_settings = {
            gecko: { id: "sophon-extension@liqhtworks.xyz", strict_min_version: "115.0" },
          };
          if (manifest.background?.service_worker) {
            manifest.background = {
              scripts: [manifest.background.service_worker],
              type: "module",
            };
          }
        }

        writeFileSync(resolve(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));

        try {
          mkdirSync(resolve(outDir, "icons"), { recursive: true });
          for (const size of [16, 48, 128]) {
            try {
              copyFileSync(`public/icons/icon-${size}.png`, resolve(outDir, `icons/icon-${size}.png`));
            } catch {
              // Icons are placeholders today; missing files are non-fatal during
              // scaffold bring-up. Drop the real PNGs into public/icons before
              // submitting to either store.
            }
          }
        } catch {
          // mkdirSync recursive is idempotent; swallow.
        }
      },
    },
  ],
  build: {
    outDir: isFirefox ? "dist-firefox" : "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, "src/popup/index.html"),
        options: resolve(__dirname, "src/options/index.html"),
        background: resolve(__dirname, "src/background/index.ts"),
        content: resolve(__dirname, "src/content/index.ts"),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === "background" || chunk.name === "content"
            ? "[name].js"
            : "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
  resolve: {
    alias: { "@": resolve(__dirname, "src") },
  },
});
