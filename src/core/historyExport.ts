import type { HistoryEvent } from '../shared/playHistory'

// Only include display data. Local IDs may themselves contain paths.
function label(value = '') {
  return /(?:https?|file|blob|data):|(?:^|\s)(?:[a-z]:[\\/]|\\\\|\/[^/\s]+\/)/i.test(value)
    ? ''
    : value.replace(/[\x00-\x1f]/g, ' ').trim()
}
const columns = [
  'title',
  'artist',
  'album',
  'source',
  'origin',
  'quality',
  'startedUTC',
  'durationSeconds',
  'positionSeconds',
  'listenedMs',
  'reportMs',
  'status'
]
export function historyExport(rows: HistoryEvent[], format: 'csv' | 'json') {
  const records = rows.map((e) => ({
    title: label(e.title),
    artist: label(e.artist),
    album: label(e.album),
    source: label(e.source),
    origin: label(e.origin),
    quality: label(e.quality),
    startedUTC: e.started ? new Date(e.started).toISOString() : null,
    durationSeconds: e.duration || null,
    positionSeconds: e.started || e.position ? e.position : null,
    listenedMs: e.started ? e.ms : null,
    reportMs: e.started ? Object.values(e.slots).reduce((a, b) => a + b, 0) : null,
    status: e.started ? e.end : 'legacy'
  }))
  if (format === 'json') return JSON.stringify({ version: 1, records }, null, 2)
  function cell(value: unknown) {
    const field = String(value ?? '')
    return '"' + (/^[=+@-]/.test(field) ? "'" : '') + field.replaceAll('"', '""') + '"'
  }
  return (
    '\uFEFF' +
    [columns.join(','), ...records.map((record) => Object.values(record).map(cell).join(','))].join('\r\n')
  )
}
