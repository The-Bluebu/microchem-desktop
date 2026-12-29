import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

export default defineConfig({
  plugins: [react(), nodePolyfills({ include: ['assert', 'buffer', 'events', 'process', 'util'], globals: { Buffer: true, global: true, process: true } })],
  server: {
    ...(process.env.MC_FROZEN_UI === "1" ? { hmr: false as const } : {}),
    watch: { ignored: ['**/.desktop-build/**', '**/.venv/**', '**/test-results/**', '**/playwright-report*/**', '**/v3 验收交付/**'] },
    host: '127.0.0.1',
    port: 4173,
    proxy: { '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false } },
  },
  preview: { host: '127.0.0.1', port: 4173 },
  // Ketcher and its bundled validators mix ESM exports with CommonJS require.
  // Dev dependency prebundling handles this; production must transform it too.
  build: { commonjsOptions: { transformMixedEsModules: true } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: true,
  },
})
