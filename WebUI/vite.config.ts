import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** ESM-safe dirname (Vite native configLoader / package `"type": "module"`). */
const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  root: ".",
  base: "/cm/modern/",
  build: {
    outDir: "war/modern",
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      input: resolve(__dirname, "src/main/ts/index.ts"),
      output: {
        entryFileNames: "assets/perc-modern-ui.js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "src/main/ts"),
      // Vendored package is linked under src/main/frontend/node_modules (Maven
      // frontend workingDirectory). Alias so `npm test` from WebUI root also works.
      "@mkd/language": resolve(__dirname, "vendor/mkd-language"),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    testTimeout: 20_000,
    hookTimeout: 20_000,
    // Lockstep with src/main/frontend/vite.config.ts (Maven workingDirectory
    // copy): worker cap + per-file isolation for the full-suite flake saga
    // (#7338). `npm test` from the WebUI root must behave the same as
    // `cd WebUI && ../mvnw clean install`. Honors VITEST_MAX_WORKERS: Maven's
    // npm-test execution pins it to 2 (#8420 / #8595), Windows CI (4 vCPUs)
    // sets 4 (#8059), and direct npm runs fall back to 8.
    isolate: true,
    maxWorkers: Number(process.env.VITEST_MAX_WORKERS ?? 8),
    // Same setup as src/main/frontend/vite.config.ts so `npm test` from
    // WebUI root also gets the jsdom location navigation mock, canvas
    // stubs, and jest-dom matchers.
    setupFiles: [resolve(__dirname, "src/main/frontend/vitest.setup.ts")],
    include: [
      "src/test/ts/**/*.{test,spec}.{ts,tsx}",
      "src/test/js/**/*.{test,spec}.js",
    ],
  },
});
