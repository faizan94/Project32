import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Set P32_API to use a server for another repo.
    proxy: { '/api': process.env['P32_API'] ?? 'http://localhost:4320' },
  },
});
