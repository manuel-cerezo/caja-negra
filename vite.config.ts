/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { createThemeScript } from "@manuel-cerezo/savia/theme";
import { readFileSync } from "node:fs";
import { lista } from "./scripts/lista.mjs";

/**
 * Savia's early theme script, inline in the <head> (also of the prerendered pages):
 * it sets data-theme before the first paint, so the page never flashes. Until
 * December 2026 the choice was kept under `theme`: it moves it once to Savia's key.
 */
const saviaTheme = {
  name: "savia-theme-script",
  transformIndexHtml: () => [{ tag: "script", children: createThemeScript({ legacyKey: "theme" }), injectTo: "head" as const }],
};

/**
 * /data/lista.json, la lista de todos los datos con su última cifra (OD-102): sale de los demás ficheros de
 * public/data, así que se calcula al servir y al construir, y no se guarda en el repo para que no se quede vieja.
 */
const makeLista = () => JSON.stringify(lista((name) => JSON.parse(readFileSync(`public/data/${name}.json`, "utf8"))));
const listaDeDatos: Plugin = {
  name: "lista-de-datos",
  configureServer(server) {
    server.middlewares.use("/data/lista.json", (_req, res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(makeLista());
    });
  },
  generateBundle() {
    if (this.environment.name === "client") this.emitFile({ type: "asset", fileName: "data/lista.json", source: makeLista() });
  },
};

// https://vite.dev/config/
export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), tailwindcss(), saviaTheme, listaDeDatos],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  build: isSsrBuild
    ? // src/prerender.tsx, which only runs once, after the main build.
      { target: "node22", outDir: "node_modules/.prerender", copyPublicDir: false }
    : {
        // Savia uses light-dark(): keep lightningcss from turning it into
        // --lightningcss-light/dark variables when it minifies (Savia's browsers).
        cssTarget: ["chrome123", "edge123", "firefox120", "safari17.5"],
        // Split the heavy charting library into its own chunk so the initial
        // bundle stays small and ECharts is only fetched when a chart renders.
        rollupOptions: {
          output: {
            manualChunks: {
              echarts: ["echarts"],
              vendor: ["react", "react-dom", "react-router-dom"],
            },
          },
        },
      },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    css: true,
  },
}));
