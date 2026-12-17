import { defineConfig } from "vite";

/**
 * Legacy bundle configuration for pre-existing jQuery/global-scope code.
 * This builds the 8 page bundles referenced by JSP files in production mode.
 *
 * Each bundle entry file uses side-effect imports (not modules) to concatenate
 * all dependencies in the required global scope, similar to the old minify-maven-plugin.
 */
export default defineConfig({
  root: ".",
  build: {
    outDir: "../../../target/generated-webui/cm",
    emptyOutDir: false, // Don't wipe the output directory (modern build already populated it)
    sourcemap: false,
    lib: {
      entry: {
        // Legacy page view packs (perc_dashboard/perc_webmgt/perc_users/
        // perc_editTemplate/perc_admin) retired in #8394 along with their
        // static-bundles.json hosts.
        "jslibMin/perc_common_ui": "./src/main/bundles/perc_common_ui.bundle.js",
      },
      formats: ["umd"],
      name: "PercBundle",
    },
    rollupOptions: {
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "[name]-[hash].js",
        assetFileNames: "[name][extname]",
      },
      // Legacy code is NOT modular; disable tree-shaking to preserve all imports
      treeshake: false,
    },
    minify: false, // Don't minify — we're just concatenating
  },
});
