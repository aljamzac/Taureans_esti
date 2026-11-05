import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://localhost:4000' },
    fs: { allow: ['..'] },   // lets Vite serve Font Awesome's font files from the parent node_modules
  },
});