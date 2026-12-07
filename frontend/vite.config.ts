import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

export default defineConfig({
  plugins: [
    react(),
  ],
  resolve: {
    alias: {
      // Kontrak tipe bersama FE ↔ BE (lihat shared/api-types.ts)
      '@shared': path.resolve(__dirname, '../shared'),
    },
  },
  server: {
    // dev server perlu izin membaca ../shared
    fs: { allow: ['..'] },
  },
})