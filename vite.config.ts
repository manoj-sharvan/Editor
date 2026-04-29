import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// Modes:
//   vite                          → development  (.env)
//   vite --mode staging           → staging      (.env.staging)
//   vite build --mode staging     → staging build
//   vite build                    → production   (.env.production)
export default defineConfig(({ mode }) => ({
  base: './', // Ensures assets are loaded relative to index.html (fixes /editor path not found)
  plugins: [react()],
  server: {
    // dev=4200, staging dev server=4201
    port: mode === 'staging' ? 4201 : 4200,
    host: true,
  },
  worker: {
    format: 'es',
  },
  build: {
    // Source maps for staging (helps debug), none for production
    sourcemap: mode === 'staging' ? true : false,
    // Separate output dirs so staging and prod builds don't collide
    outDir: mode === 'staging' ? 'dist-staging' : 'dist',
    chunkSizeWarningLimit: 2000,
  },
}))
