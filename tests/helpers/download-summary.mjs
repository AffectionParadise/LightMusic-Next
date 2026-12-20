import { readdirSync, readFileSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
const root = '.scratch/runs/reports'
const file = readdirSync(root)
  .filter((f) => f.startsWith('download-center-' + process.platform + '-'))
  .sort()
  .at(-1)
const { rows, fixed } = JSON.parse(readFileSync(join(root, file), 'utf8'))
const result = rows
  .map((row) => {
    if (row.scope === 'catalogue') return row.src + (row.count ? 'C' : '-')
    const match = row.tried?.find((i) => i.direct?.integrity)
    const j = match?.direct
    const missing =
      !row.count && !row.pin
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
        match?.upgrade?.integrity && match.upgrade.pause?.restored && 'Y',
        j?.tags?.title && !j.tags.warning && 'T',
        (j?.lyrics?.length || row.tried?.some((t) => t.lyricOnly?.integrity)) && 'L'
      ]
        .filter(Boolean)
        .join('') || missing)
    )
  })
  .join(' ')
console.log(result)
if (process.env.GITHUB_ACTIONS) {
  const details = []
  for (const row of rows) {
    if (row.scope === 'catalogue') continue
    const results =
      row.tried
        ?.flatMap((t) => [t.direct, t.upgrade])
        .concat(row.switch)
        .filter(Boolean) || []
    const codes = (a) => (a || []).filter((v) => /^[a-zA-Z0-9_.-]{1,72}$/.test(v)).join(',')
    const summary = results
      .map((j) =>
        [
          j.integrity ? j.source : j.issue || (j.state === '已跳过' ? 'skip' : 'none'),
          j.pause?.reason,
          codes(j.trace)
        ]
          .filter(Boolean)
          .join('/')
      )
      .join(' ')
    details.push(
      (row.videoProbe ? 'v' : '') +
        row.src +
        ' ' +
        (row.pin && /^[a-f0-9]{12}$/.test(row.pin)
          ? row.pin + (row.selection === 'saved' ? '.saved ' : '.live ')
          : '') +
        (codes(row.catalogue) || codes(row.trace) || 'query') +
        ' ' +
        row.count +
        ' ' +
        summary
    )
  }
  // Keep all provider outcomes visible even when the runner caps annotations.
  for (let i = 0; i < details.length; i += 7)
    console.log('::notice::' + details.slice(i, i + 7).join(' | '))
}
if (process.env.GITHUB_OUTPUT)
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    (process.platform === 'darwin' ? 'macos' : 'linux') + '=' + result + '\n'
  )
if (
  rows.length !== 28 ||
  (fixed &&
    (rows.filter((r) => r.pin).length !== 26 ||
      rows.some((r) => r.pin && (r.tried?.length !== 1 || r.tried[0].key !== r.pin)))) ||
  !rows.some((r) => r.tried?.some((t) => t.direct?.integrity)) ||
  rows.some((r) => r.error && r.tried?.length)
)
  process.exitCode = 1
