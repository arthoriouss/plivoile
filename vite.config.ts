import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [react()],
  server: { strictPort: true },
  // pdf.js is imported only when a PDF arrives: prebundle it so the dev
  // server does not reload the page on first use.
  optimizeDeps: { include: ["pdfjs-dist"] },
});
