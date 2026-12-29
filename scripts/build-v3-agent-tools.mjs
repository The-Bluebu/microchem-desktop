import { build } from 'esbuild'
import path from 'node:path'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const outputRoot = process.env.MICROCHEM_DESKTOP_OUTPUT_ROOT
  ? path.resolve(process.env.MICROCHEM_DESKTOP_OUTPUT_ROOT)
  : path.join(root, '.desktop-build', process.argv.includes('--qa61') ? '61' : 'v3')
const output = path.join(outputRoot, 'agent', 'local-tools.cjs')
await mkdir(path.dirname(output), { recursive: true })
await build({
  entryPoints: [path.join(root, 'src/reactions/agent/local-tools.ts')],
  outfile: output,
  platform: 'node', format: 'cjs', bundle: true, target: 'node22',
})
