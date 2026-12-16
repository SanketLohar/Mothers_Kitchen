import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import tailwindcss from "@tailwindcss/vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const itplApiKey = env.ITPL_API_KEY || process.env.ITPL_API_KEY || "";

  return {
    base: "/",
    plugins: [TanStackRouterVite(), react(), tailwindcss()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
    },
    server: {
      port: 5173,
      strictPort: false,
      proxy: {
        "/api/itpl": {
          target: "https://app.itplconnect.com/api/v1",
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api\/itpl/, ""),
          headers: itplApiKey ? { "X-API-Key": itplApiKey } : {},
        },
      },
    },
  };
});
