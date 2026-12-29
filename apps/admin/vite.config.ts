import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// "npm run dev" in this folder forwards API calls to the local server.
const server = 'http://localhost:4000';
export default defineConfig({
  base: '/admin/', plugins: [react()],
  server: { port: 5173, proxy: { '/api': server, '/uploads': server, '/invoice': server, '/socket.io': { target: server, ws: true } } },
});
