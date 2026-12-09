import { fileURLToPath, URL } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 开发期与生产同源：所有 /v1（含协同 WS）、/healthz、/readyz 都转发到后端。
const apiTarget = process.env.API_UPSTREAM ?? "http://127.0.0.1:8080";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/v1": { target: apiTarget, changeOrigin: false, ws: true },
      "/healthz": { target: apiTarget, changeOrigin: false },
      "/readyz": { target: apiTarget, changeOrigin: false },
    },
  },
  build: { outDir: "dist", assetsDir: "assets" },
});
