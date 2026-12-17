import { defineConfig } from "vite";

export default defineConfig({
  // Relative paths so the built site works from any folder or GitHub Pages.
  base: "./",
  server: { port: 5188 },
  build: { target: "es2022", chunkSizeWarningLimit: 4000 },
  optimizeDeps: { exclude: ["@mediapipe/tasks-vision"] },
});
