import { readdirSync, readFileSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import recordings from './download-recordings.json' with { type: 'json' }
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
  console.log('::notice::FLAGS ' + result)
  const details = []
  const receipts = []
  const receipt = (job) => {
    if (!job?.integrity || !/^[A-Z]{2}$/.test(job.source)) return '-'
    const checked = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : 0)
    const offset = checked(job.pause?.restored)
    const saved = checked(job.pause?.checkpoint)
    if (offset && (offset !== saved || offset >= job.bytes)) process.exitCode = 1
    return [job.source, checked(job.bytes), saved, offset].join('.')
  }
  for (const row of rows) {
    if (row.scope === 'catalogue') continue
    const sample = row.tried?.[0]
    if (fixed && sample) {
      const id = (row.videoProbe ? 'v' : '') + row.src
      if (!/^v?[A-Z]{2}$/.test(id)) throw Error('source')
      receipts.push([id, receipt(sample.direct), receipt(row.switch), receipt(sample.upgrade)].join('/'))
    }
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
  for (let i = 0; i < receipts.length; i += 13)
    console.log('::notice::FILES ' + receipts.slice(i, i + 13).join(' '))
}
if (process.env.GITHUB_OUTPUT)
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    { darwin: 'macos', linux: 'linux', win32: 'windows' }[process.platform] + '=' + result + '\n'
  )
// An explicit focused run has a different manifest. Never infer it from
// the number of rows: a truncated full run must still fail.
const focused = process.argv[2] === '--resume-check'
const expected = focused ? ['FS', 'QI', 'QS', 'KG', 'MG', 'HF', 'GG'] : Object.keys(recordings)
const remaining = new Set(expected)
const badRecording = rows.some((row) => {
  if (row.scope === 'catalogue') return focused || !['DB', 'DT'].includes(row.src)
  const id = (row.videoProbe ? 'v' : '') + row.src
  if (!remaining.delete(id)) return true
  if (!fixed) return focused
  const pin = createHash('sha256').update(recordings[id].remote.id).digest('hex').slice(-12)
  return row.pin !== pin || row.tried?.length !== 1 || row.tried[0].key !== pin
})
if (
  rows.length !== (focused ? 7 : 28) ||
  (!focused && !['DB', 'DT'].every((src) => rows.some((r) => r.scope === 'catalogue' && r.src === src))) ||
  badRecording ||
  remaining.size ||
  !rows.some((r) => r.tried?.some((t) => t.direct?.integrity)) ||
  rows.some((r) => r.error && r.tried?.length)
)
  process.exitCode = 1
