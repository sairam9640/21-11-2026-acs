import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-ignore plain JS build step
import telugu from './i18n/telugu.cjs';
import words from './i18n/te.json';

export default defineConfig({
  plugins: [react({ babel: { plugins: [[telugu, { words }]] } })],
  build: {
    sourcemap: false,
    reportCompressedSize: false,
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});
