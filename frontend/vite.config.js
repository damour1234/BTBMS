import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // Dev-only proxy so the frontend can call /api without CORS issues.
      // Production build talks to VITE_API_URL instead (see services/api.js).
      '/api': { target: 'http://localhost:5000', changeOrigin: true },
    },
  },
});
