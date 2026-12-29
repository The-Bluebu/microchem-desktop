import { defineConfig, mergeConfig } from 'vitest/config'
import base from './vite.config'
import path from 'node:path'
const outputRoot = process.env.MICROCHEM_DESKTOP_OUTPUT_ROOT
  ? path.resolve(process.env.MICROCHEM_DESKTOP_OUTPUT_ROOT)
  : path.resolve('.desktop-build/v3')
export default mergeConfig(base, defineConfig({
  cacheDir: path.join(outputRoot, 'vite-cache'),
  build: { outDir: path.join(outputRoot, 'frontend') },
}))
