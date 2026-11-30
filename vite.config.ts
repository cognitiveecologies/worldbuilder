import 'dotenv/config';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API_PORT = Number(process.env.API_PORT ?? 5478);

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.PORT ?? 5473),
    // Listen on all interfaces so the app is reachable from an iPad over the
    // local network while the Mac is awake.
    host: true,
    proxy: {
      '/api': `http://localhost:${API_PORT}`,
      '/images': `http://localhost:${API_PORT}`,
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
