import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

// Text recognition runs in the app, from these files only: never from a CDN.
// Tesseract finds its worker, core and language data by name, so they are
// served under fixed paths rather than hashed ones.
const require = createRequire(import.meta.url);
const ocrFiles: Record<string, string> = {
  "ocr/worker.min.js": "tesseract.js/dist/worker.min.js",
  "ocr/core.wasm.js": "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "ocr/fra.traineddata.gz":
    "@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz",
};
function ocrAssets(): Plugin {
  const read = (name: string) => readFileSync(require.resolve(ocrFiles[name]));
  return {
    name: "plivoile-ocr-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split("?")[0].slice(1) ?? "";
        if (!(name in ocrFiles)) return next();
        res.setHeader(
          "Content-Type",
          name.endsWith(".js") ? "text/javascript" : "application/octet-stream",
        );
        res.end(read(name));
      });
    },
    generateBundle() {
      for (const fileName of Object.keys(ocrFiles))
        this.emitFile({ type: "asset", fileName, source: read(fileName) });
    },
  };
}

export default defineConfig({
  plugins: [react(), ocrAssets()],
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
  },
  server: { strictPort: true },
  // pdf.js is imported only when a PDF arrives: prebundle it so the dev
  // server does not reload the page on first use. Same for Tesseract.
  optimizeDeps: { include: ["pdfjs-dist", "tesseract.js"] },
});
