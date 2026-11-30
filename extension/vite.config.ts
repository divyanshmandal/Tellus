import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";
import { copyFileSync, mkdirSync, existsSync, readdirSync } from "fs";

// Plugin to copy manifest and icons, and move HTML files to root
function copyExtensionFiles() {
  return {
    name: "copy-extension-files",
    closeBundle() {
      // Copy manifest & worklet processor
      try {
        copyFileSync("public/manifest.json", "dist/manifest.json");
        copyFileSync("public/pcm-processor.js", "dist/pcm-processor.js");
        console.log("✅ Copied manifest.json & pcm-processor.js");
      } catch (e) {
        console.error("Failed to copy extension public files:", e);
      }

      // Copy icons dir if exists
      if (existsSync("public/icons")) {
        mkdirSync("dist/icons", { recursive: true });
        const iconFiles = readdirSync("public/icons");
        iconFiles.forEach((f) => {
          copyFileSync(`public/icons/${f}`, `dist/icons/${f}`);
        });
        console.log("✅ Copied icons");
      }

      // Move popup.html to dist root
      try {
        copyFileSync("dist/src/popup/popup.html", "dist/popup.html");
        console.log("✅ Moved popup.html to dist root");
      } catch (e) {
        console.warn("Could not move popup.html:", e);
      }

      // Move offscreen.html to dist root
      try {
        copyFileSync("dist/src/offscreen/offscreen.html", "dist/offscreen.html");
        console.log("✅ Moved offscreen.html to dist root");
      } catch (e) {
        console.warn("Could not move offscreen.html:", e);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), copyExtensionFiles()],
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    minify: false,
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, "src/popup/popup.html"),
        background: resolve(__dirname, "src/background/background.ts"),
        content: resolve(__dirname, "src/content/content.ts"),
        offscreen: resolve(__dirname, "src/offscreen/offscreen.html"),
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (["background", "content", "offscreen"].includes(chunkInfo.name)) {
            return "[name].js";
          }
          return "assets/[name].js";
        },
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: (assetInfo) => {
          if (assetInfo.name === "content.css") return "content.css";
          return "assets/[name]-[hash][extname]";
        },
      },
    },
  },
  css: {
    postcss: "./postcss.config.js",
  },
});
