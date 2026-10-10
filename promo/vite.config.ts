import { defineConfig } from 'vite'

// The page imports the brand SVGs from ../assets/brand.
export default defineConfig({
  server: { fs: { allow: ['..'] } },
})
