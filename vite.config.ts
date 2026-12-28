import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The Cloudflare plugin runs the real room code in dev and preview too.
export default defineConfig({
  plugins: [react(), cloudflare({ persistState: false })],
});
