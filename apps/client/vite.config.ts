import { defineConfig } from "vite";

export default defineConfig({
  server: {
    host: true,
    // Online games: forward the API and its WebSockets to `wrangler dev` (pnpm dev:worker).
    proxy: { "/api": { target: "http://localhost:8787", ws: true } },
  },
  build: { target: "es2022", chunkSizeWarningLimit: 2000 },
});
