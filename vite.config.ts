import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { attachRooms } from "./server/rooms.ts";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: "chukki-local-rooms",
      configureServer(server) {
        if (server.httpServer) attachRooms(server.httpServer);
      },
      configurePreviewServer(server) {
        if (server.httpServer) attachRooms(server.httpServer);
      },
    },
  ],
});
