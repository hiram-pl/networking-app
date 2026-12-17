import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  cacheDir: ".vite",
  // Evolu ships SQLite as WASM and runs it in workers; pre-bundling breaks that.
  optimizeDeps: {
    exclude: ["@evolu/sqlite-wasm", "kysely", "@evolu/react-web"],
  },
  plugins: [
    tailwindcss(),
    react(),
    VitePWA({
      registerType: "prompt",
      manifest: {
        name: "Network",
        short_name: "Network",
        description: "A local-first, end-to-end encrypted personal networking CRM.",
        theme_color: "#0f172a",
        background_color: "#f8fafc",
        display: "standalone",
        icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,wasm}"],
        importScripts: ["sw-notifications.js"],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
      },
    }),
  ],
});
