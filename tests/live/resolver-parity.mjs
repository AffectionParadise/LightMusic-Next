import { matrix, collectSamples } from '../helpers/parity-samples.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
const routes = process.argv.slice(2)
const result = await collectSamples(
  routes.length
    ? routes
    : [
        ...matrix,
        'NC:search',
        'KW:search',
        'KG:search',
        'QS:search',
        'MG:search',
        'QQ:mvTop',
        'NC:programSearch'
      ],
  { audit: true }
)
const rows = Object.entries(result).flatMap(([key, list]) => list.map(({ row }) => ({ key, ...row })))
for (const r of rows) console.log(r.key, r.index, r.java, r.play, r.download)
mkdirSync('.scratch/parity-next', { recursive: true })
writeFileSync(
  '.scratch/parity-next/' + (routes.length ? 'subset' : 'audit') + '.json',
  JSON.stringify(rows, null, 2) + '\n'
)
if (
  Object.values(result).some((list) => !list.length) ||
  rows.some((r) => !r.java || r.java === 'no-result' || (/^https?$/.test(r.java) && r.play !== 'bytes'))
)
  process.exitCode = 1
