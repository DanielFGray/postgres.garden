import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  resolve: {
    alias: {
      lib: resolve(__dirname, "lib"),
    },
  },
  build: {
    lib: {
      entry: {
        "playground-view": resolve(__dirname, "src/features/playground/webview/view/index.ts"),
        "playground-panel": resolve(__dirname, "src/features/playground/webview/panel/index.ts"),
        "erd-viewer": resolve(__dirname, "src/features/erd/webview/entry.tsx"),
        "account-settings": resolve(__dirname, "src/features/account/webview/index.ts"),
        "auth-panel": resolve(__dirname, "src/features/auth-panel/webview/index.ts"),
        "feedback-panel": resolve(__dirname, "src/features/feedback/webview/index.ts"),
      },
      formats: ["es"],
      fileName: (format, entryName) => `${entryName}.js`,
    },
    outDir: "src/webview-dist",
    emptyOutDir: true,
    minify: false, // Easier debugging during development
    sourcemap: true,
    rollupOptions: {
      output: {
        inlineDynamicImports: false,
        manualChunks: undefined,
        chunkFileNames: "[name].js",
        assetFileNames: "[name][extname]",
      },
    },
  },
});
