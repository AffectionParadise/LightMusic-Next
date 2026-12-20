import { readdirSync, readFileSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
const root = '.scratch/runs/reports'
const file = readdirSync(root)
  .filter((f) => f.startsWith('download-center-' + process.platform + '-'))
  .sort()
  .at(-1)
const { rows } = JSON.parse(readFileSync(join(root, file), 'utf8'))
const result = rows
  .map((row) => {
    if (row.scope === 'catalogue') return row.src + (row.count ? 'C' : '-')
    const match = row.tried?.find((i) => i.direct?.integrity)
    const j = match?.direct
    const missing = !row.count
      ? '0'
      : row.tried?.some((t) => t.direct?.limit)
        ? '!'
        : row.tried?.some((t) => t.direct?.issue === 'network')
          ? 'N'
          : '-'
    return (
      (row.videoProbe ? 'v' : '') +
      row.src +
      ([
        j && 'D',
        j?.pause?.restored && 'R',
        row.switch?.integrity && 'S',
        row.switch?.integrity && row.switch.pause?.restored && 'X',
        match?.upgrade?.integrity && 'U',
        j?.tags?.title && !j.tags.warning && 'T',
        (j?.lyrics?.length || row.tried?.some((t) => t.lyricOnly?.integrity)) && 'L'
      ]
        .filter(Boolean)
        .join('') || missing)
    )
  })
  .join(' ')
console.log(result)
if (process.env.GITHUB_OUTPUT)
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    (process.platform === 'darwin' ? 'macos' : 'linux') + '=' + result + '\n'
  )
if (
  rows.length !== 28 ||
  !rows.some((r) => r.tried?.some((t) => t.direct?.integrity)) ||
  rows.some((r) => r.error && r.tried?.length)
)
  process.exitCode = 1
